"""Lapisan database untuk sistem monitoring banjir.

Dua mode (dipilih otomatis):
  * Turso (produksi / Vercel)  -> jika TURSO_DATABASE_URL diisi. Komunikasi lewat HTTP API Turso
    (protokol Hrana "/v2/pipeline") memakai urllib bawaan Python, jadi tidak perlu library native.
  * SQLite lokal (development)  -> jika TURSO_DATABASE_URL kosong. File: backend/flood.db

Turso memakai libSQL (turunan SQLite), jadi semua query SQL di bawah sama untuk kedua mode.
"""
import base64
import json
import os
import sqlite3
import threading
import urllib.error
import urllib.request

import envloader  # noqa: F401  (memuat backend/.env saat development)

TURSO_URL = os.environ.get("TURSO_DATABASE_URL", "").strip()
TURSO_TOKEN = os.environ.get("TURSO_AUTH_TOKEN", "").strip()
DB_PATH = os.environ.get("FLOOD_DB", os.path.join(os.path.dirname(__file__), "flood.db"))

USE_TURSO = bool(TURSO_URL)
DB_LABEL = TURSO_URL if USE_TURSO else DB_PATH

# Nilai default pengaturan (semua dalam cm atau cm/menit).
# - sensor_height_cm : jarak sensor ke dasar sungai/wadah (titik nol ketinggian air)
# - waspada/siaga/awas_cm : batas ketinggian air untuk tiap status
# - rate_threshold_cm_min : laju kenaikan yang dianggap cepat (status naik 1 tingkat)
# - rate_window_min : jendela waktu untuk menghitung laju & prediksi
# - anomaly_jump_cm : lonjakan maksimum antar-pembacaan sebelum ditandai anomali
# - offline_after_s : perangkat dianggap offline jika tidak mengirim data selama ini
DEFAULT_SETTINGS = {
    "sensor_height_cm": 100.0,
    "waspada_cm": 40.0,
    "siaga_cm": 60.0,
    "awas_cm": 80.0,
    "rate_threshold_cm_min": 1.0,
    "rate_window_min": 5.0,
    "anomaly_jump_cm": 25.0,
    "offline_after_s": 15.0,
}

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS readings (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        device_id     TEXT    NOT NULL,
        ts            INTEGER NOT NULL,          -- epoch milidetik
        distance_cm   REAL    NOT NULL,          -- jarak mentah dari HC-SR04
        level_cm      REAL,                      -- ketinggian air = sensor_height - distance
        rate_cm_min   REAL,                      -- laju kenaikan (cm/menit)
        status        TEXT,                      -- NORMAL / WASPADA / SIAGA / AWAS
        anomaly       INTEGER NOT NULL DEFAULT 0,
        anomaly_note  TEXT,
        pred_15_cm    REAL,                      -- prediksi ketinggian 15 menit lagi
        pred_30_cm    REAL,                      -- prediksi ketinggian 30 menit lagi
        eta_awas_min  REAL,                      -- estimasi menit menuju status AWAS
        confidence    REAL,                      -- R^2 regresi (0..1)
        rssi          INTEGER
    )""",
    "CREATE INDEX IF NOT EXISTS idx_readings_ts ON readings(ts)",
    "CREATE INDEX IF NOT EXISTS idx_readings_dev_ts ON readings(device_id, ts)",
    """CREATE TABLE IF NOT EXISTS alerts (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        ts            INTEGER NOT NULL,
        device_id     TEXT    NOT NULL,
        type          TEXT    NOT NULL,          -- STATUS / RATE / ANOMALY / OFFLINE
        status        TEXT,
        level_cm      REAL,
        message       TEXT    NOT NULL,
        acknowledged  INTEGER NOT NULL DEFAULT 0
    )""",
    "CREATE INDEX IF NOT EXISTS idx_alerts_ts ON alerts(ts)",
    "CREATE INDEX IF NOT EXISTS idx_alerts_dev_type ON alerts(device_id, type, ts)",
    """CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY,
        value REAL NOT NULL
    )""",
]

READING_COLS = ["device_id", "ts", "distance_cm", "level_cm", "rate_cm_min", "status", "anomaly",
                "anomaly_note", "pred_15_cm", "pred_30_cm", "eta_awas_min", "confidence", "rssi"]


# ======================================================================
#  Driver Turso (HTTP)
# ======================================================================
def _turso_endpoint() -> str:
    url = TURSO_URL
    if url.startswith("libsql://"):
        url = "https://" + url[len("libsql://"):]
    return url.rstrip("/") + "/v2/pipeline"


def _to_value(v):
    if v is None:
        return {"type": "null"}
    if isinstance(v, bool):
        return {"type": "integer", "value": str(int(v))}
    if isinstance(v, int):
        return {"type": "integer", "value": str(v)}
    if isinstance(v, float):
        return {"type": "float", "value": v}
    if isinstance(v, bytes):
        return {"type": "blob", "base64": base64.b64encode(v).decode()}
    return {"type": "text", "value": str(v)}


def _from_value(v):
    t = v.get("type")
    if t == "null":
        return None
    if t == "integer":
        return int(v["value"])
    if t == "float":
        return float(v["value"])
    if t == "blob":
        return base64.b64decode(v.get("base64", ""))
    return v.get("value")


class Result:
    def __init__(self, rows: list, lastrowid=None):
        self.rows = rows
        self.lastrowid = lastrowid


def _turso_run(statements: list) -> list:
    """Jalankan beberapa statement dalam satu request HTTP. statements: [(sql, args)]."""
    reqs = [{"type": "execute", "stmt": {"sql": sql, "args": [_to_value(a) for a in args]}}
            for sql, args in statements]
    reqs.append({"type": "close"})
    data = json.dumps({"requests": reqs}).encode()
    headers = {"Content-Type": "application/json"}
    if TURSO_TOKEN:
        headers["Authorization"] = f"Bearer {TURSO_TOKEN}"
    req = urllib.request.Request(_turso_endpoint(), data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            body = json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"Turso HTTP {e.code}: {e.read().decode(errors='replace')}") from e

    out = []
    for res in body["results"][:len(statements)]:
        if res.get("type") != "ok":
            raise RuntimeError(f"Turso error: {res.get('error', {}).get('message', res)}")
        result = res["response"]["result"]
        cols = [c["name"] for c in result["cols"]]
        rows = [{c: _from_value(v) for c, v in zip(cols, row)} for row in result["rows"]]
        rid = result.get("last_insert_rowid")
        out.append(Result(rows, int(rid) if rid is not None else None))
    return out


# ======================================================================
#  Driver SQLite lokal
# ======================================================================
_local = threading.local()


def _sqlite_conn() -> sqlite3.Connection:
    conn = getattr(_local, "conn", None)
    if conn is None:
        conn = sqlite3.connect(DB_PATH, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        _local.conn = conn
    return conn


def _sqlite_run(statements: list) -> list:
    conn = _sqlite_conn()
    out = []
    try:
        for sql, args in statements:
            cur = conn.execute(sql, args)
            out.append(Result([dict(r) for r in cur.fetchall()], cur.lastrowid))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return out


# ======================================================================
#  API umum
# ======================================================================
_initialized = False


def run_many(statements: list) -> list:
    if not _initialized:
        init_db()
    return (_turso_run if USE_TURSO else _sqlite_run)(statements)


def run(sql: str, args=()) -> Result:
    return run_many([(sql, list(args))])[0]


def fetch_all(sql: str, args=()) -> list:
    return run(sql, args).rows


def fetch_one(sql: str, args=()):
    rows = fetch_all(sql, args)
    return rows[0] if rows else None


def init_db():
    """Membuat tabel bila belum ada. Dipanggil otomatis pada query pertama tiap instance."""
    global _initialized
    stmts = [(s, []) for s in SCHEMA]
    stmts += [("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", [k, v])
              for k, v in DEFAULT_SETTINGS.items()]
    (_turso_run if USE_TURSO else _sqlite_run)(stmts)
    _initialized = True


# ---------------- settings ----------------
def get_settings() -> dict:
    rows = fetch_all("SELECT key, value FROM settings")
    s = dict(DEFAULT_SETTINGS)
    s.update({r["key"]: float(r["value"]) for r in rows})
    return s


def update_settings(new_values: dict) -> dict:
    stmts = [("INSERT INTO settings(key, value) VALUES (?, ?) "
              "ON CONFLICT(key) DO UPDATE SET value=excluded.value", [k, float(v)])
             for k, v in new_values.items() if k in DEFAULT_SETTINGS]
    if stmts:
        run_many(stmts)
    return get_settings()


# ---------------- readings ----------------
def insert_reading(r: dict) -> int:
    sql = (f"INSERT INTO readings({', '.join(READING_COLS)}) "
           f"VALUES ({', '.join('?' * len(READING_COLS))})")
    return run(sql, [r.get(c) for c in READING_COLS]).lastrowid


def reading_context(device_id: str, since_ms: int, limit: int = 500) -> dict:
    """Semua data yang dibutuhkan untuk memproses satu pembacaan baru, dalam SATU request ke DB:
    pengaturan, riwayat valid (jendela tren), 5 pembacaan mentah terakhir, pembacaan valid terakhir."""
    res = run_many([
        ("SELECT key, value FROM settings", []),
        ("""SELECT ts, level_cm FROM readings
            WHERE device_id=? AND ts>=? AND anomaly=0 ORDER BY ts DESC LIMIT ?""",
         [device_id, since_ms, limit]),
        ("""SELECT ts, level_cm, anomaly, anomaly_note FROM readings
            WHERE device_id=? ORDER BY ts DESC LIMIT 5""", [device_id]),
        ("SELECT * FROM readings WHERE device_id=? AND anomaly=0 ORDER BY ts DESC LIMIT 1",
         [device_id]),
    ])
    s = dict(DEFAULT_SETTINGS)
    s.update({r["key"]: float(r["value"]) for r in res[0].rows})
    return {
        "settings": s,
        "history": list(reversed(res[1].rows)),
        "recent_raw": list(reversed(res[2].rows)),
        "prev": res[3].rows[0] if res[3].rows else None,
    }


def get_readings(since_ms: int, device_id: str = None, limit: int = 5000) -> list:
    q = "SELECT * FROM readings WHERE ts>=?"
    args = [since_ms]
    if device_id:
        q += " AND device_id=?"
        args.append(device_id)
    q += " ORDER BY ts DESC LIMIT ?"
    args.append(limit)
    return list(reversed(fetch_all(q, args)))


def get_readings_downsampled(since_ms: int, until_ms: int, device_id: str = None,
                             max_points: int = 1500) -> list:
    """Data untuk grafik. Bila titik valid > max_points, dirata-rata per bucket waktu di sisi DB
    (agar tidak mengirim puluhan ribu baris lewat jaringan). Anomali selalu dikirim apa adanya."""
    dev_sql = " AND device_id=?" if device_id else ""
    dev_args = [device_id] if device_id else []

    n = fetch_one(f"SELECT COUNT(*) AS n FROM readings WHERE ts>=? AND anomaly=0{dev_sql}",
                  [since_ms] + dev_args)["n"]
    if n <= max_points:
        return get_readings(since_ms, device_id, max_points * 2)

    bucket = max(1, -(-(until_ms - since_ms) // max_points))  # lebar bucket (ms), dibulatkan ke atas
    res = run_many([
        # status/prediksi diambil dari baris terakhir tiap bucket; level & jarak dirata-rata
        (f"""SELECT r.*, g.avg_level, g.avg_dist FROM readings r
             JOIN (SELECT MAX(id) AS mid, AVG(level_cm) AS avg_level, AVG(distance_cm) AS avg_dist
                   FROM readings WHERE ts>=? AND anomaly=0{dev_sql}
                   GROUP BY ts / ?) g ON r.id = g.mid""",
         [since_ms] + dev_args + [bucket]),
        (f"SELECT * FROM readings WHERE ts>=? AND anomaly=1{dev_sql} ORDER BY ts DESC LIMIT 1000",
         [since_ms] + dev_args),
    ])
    out = []
    for r in res[0].rows:
        r["level_cm"] = round(r.pop("avg_level"), 2)
        r["distance_cm"] = round(r.pop("avg_dist"), 2)
        out.append(r)
    return sorted(out + res[1].rows, key=lambda r: r["ts"])


def get_status_bundle(device_id: str, since_ms: int) -> dict:
    """Data endpoint /api/status dalam satu request ke DB."""
    dev_sql = " WHERE device_id=?" if device_id else ""
    dev_and = " AND device_id=?" if device_id else ""
    dev_args = [device_id] if device_id else []
    res = run_many([
        ("SELECT key, value FROM settings", []),
        (f"SELECT * FROM readings{dev_sql} ORDER BY ts DESC LIMIT 1", dev_args),
        ("SELECT device_id, MAX(ts) AS last_seen, COUNT(*) AS total FROM readings GROUP BY device_id", []),
        # Statistik ketinggian hanya dari data valid; anomali dihitung terpisah.
        (f"""SELECT COUNT(*) AS n,
                    MIN(CASE WHEN anomaly=0 THEN level_cm END) AS min_level,
                    MAX(CASE WHEN anomaly=0 THEN level_cm END) AS max_level,
                    AVG(CASE WHEN anomaly=0 THEN level_cm END) AS avg_level,
                    MAX(CASE WHEN anomaly=0 THEN rate_cm_min END) AS max_rate,
                    SUM(anomaly) AS anomalies
             FROM readings WHERE ts>=?{dev_and}""", [since_ms] + dev_args),
    ])
    s = dict(DEFAULT_SETTINGS)
    s.update({r["key"]: float(r["value"]) for r in res[0].rows})
    return {
        "settings": s,
        "latest": res[1].rows[0] if res[1].rows else None,
        "devices": res[2].rows,
        "stats": res[3].rows[0],
    }


def get_devices() -> list:
    return fetch_all(
        "SELECT device_id, MAX(ts) AS last_seen, COUNT(*) AS total FROM readings GROUP BY device_id"
    )


# ---------------- alerts ----------------
def insert_alert(a: dict) -> dict:
    rid = run(
        "INSERT INTO alerts(ts, device_id, type, status, level_cm, message) VALUES (?, ?, ?, ?, ?, ?)",
        [a["ts"], a["device_id"], a["type"], a.get("status"), a.get("level_cm"), a["message"]],
    ).lastrowid
    return dict(a, id=rid, acknowledged=0)


def get_alerts(limit: int = 50, after_id: int = 0) -> list:
    return fetch_all(
        "SELECT * FROM alerts WHERE id>? ORDER BY ts DESC LIMIT ?", [after_id, limit]
    )


def last_alert(device_id: str, type_: str):
    return fetch_one(
        "SELECT * FROM alerts WHERE device_id=? AND type=? ORDER BY ts DESC LIMIT 1",
        [device_id, type_],
    )


def ack_alert(alert_id: int):
    run("UPDATE alerts SET acknowledged=1 WHERE id=?", [alert_id])


def ack_all_alerts():
    run("UPDATE alerts SET acknowledged=1 WHERE acknowledged=0")
