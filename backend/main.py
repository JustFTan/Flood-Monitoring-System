"""
IoT-Based Flood Monitoring and Early Warning System – Backend
FastAPI + Turso (libSQL) — siap deploy ke Vercel (serverless)

Lokal     :  uvicorn main:app --host 0.0.0.0 --port 8000   (tanpa env Turso -> SQLite lokal)
Vercel    :  deploy folder backend/ (Vercel otomatis mendeteksi `app` FastAPI di main.py)
Dokumentasi API otomatis: /docs

Catatan serverless: tidak ada proses yang hidup terus, jadi
  * dashboard memakai polling (bukan Server-Sent Events),
  * pengecekan perangkat offline dilakukan setiap kali dashboard meminta /api/status atau /api/alerts.
"""
import csv
import io
import os
import time
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field

import envloader  # noqa: F401  (harus sebelum modul lain membaca environment)
import analytics
import database as db
from notifier import notify, telegram_enabled

DEVICE_API_KEY = os.environ.get("DEVICE_API_KEY", "").strip()  # kosong = tanpa autentikasi
CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "*").split(",")
ANOMALY_ALERT_COOLDOWN_S = 300
# Server Vercel memakai UTC; waktu di CSV dikonversi ke zona lokal (default WIB, UTC+7).
LOCAL_TZ = timezone(timedelta(hours=float(os.environ.get("TZ_OFFSET_HOURS", "7"))))


def now_ms() -> int:
    return int(time.time() * 1000)


# ======================================================================
#  Pemrosesan data sensor
# ======================================================================
def process_reading(device_id: str, distance_cm: float, rssi: Optional[int]):
    ts = now_ms()
    # Ambil konteks (settings + riwayat 24 jam, maks 500 titik) dalam satu request DB,
    # lalu riwayat disaring sesuai jendela tren dari settings.
    ctx = db.reading_context(device_id, ts - 24 * 3600 * 1000)
    settings = ctx["settings"]
    level = analytics.distance_to_level(distance_cm, settings)

    window_ms = int(settings["rate_window_min"] * 60000)
    history = [h for h in ctx["history"] if h["ts"] >= ts - window_ms]
    recent_raw = ctx["recent_raw"]
    prev = ctx["prev"]
    prev_status = prev["status"] if prev else "NORMAL"

    is_anom, note = analytics.detect_anomaly(
        distance_cm, level, [h["level_cm"] for h in history], recent_raw, settings
    )

    if is_anom:
        # Data anomali tetap disimpan (untuk audit) tapi tidak mengubah status/tren.
        rec = {
            "device_id": device_id, "ts": ts, "distance_cm": distance_cm, "level_cm": round(level, 2),
            "rate_cm_min": prev["rate_cm_min"] if prev else 0.0, "status": prev_status,
            "anomaly": 1, "anomaly_note": note,
            "pred_15_cm": None, "pred_30_cm": None, "eta_awas_min": None, "confidence": None,
            "rssi": rssi,
        }
        reasons = [note]
    else:
        trend = analytics.compute_trend(history, ts, level, settings)
        status, reasons = analytics.classify(level, trend, settings)
        rec = {
            "device_id": device_id, "ts": ts, "distance_cm": distance_cm, "level_cm": round(level, 2),
            "rate_cm_min": trend["rate_cm_min"], "status": status,
            "anomaly": 0, "anomaly_note": None,
            "pred_15_cm": trend["pred_15_cm"], "pred_30_cm": trend["pred_30_cm"],
            "eta_awas_min": trend["eta_awas_min"], "confidence": trend["confidence"],
            "rssi": rssi,
        }

    rec["id"] = db.insert_reading(rec)
    rec["reasons"] = reasons

    # -------- aturan notifikasi --------
    if is_anom:
        last = db.last_alert(device_id, "ANOMALY")
        if not last or ts - last["ts"] > ANOMALY_ALERT_COOLDOWN_S * 1000:
            notify(db.insert_alert({
                "ts": ts, "device_id": device_id, "type": "ANOMALY", "status": prev_status,
                "level_cm": level, "message": f"Anomali sensor: {note}",
            }))
    elif rec["status"] != prev_status:
        up = analytics.status_rank(rec["status"]) > analytics.status_rank(prev_status)
        if up:
            msg = f"Status naik {prev_status} → {rec['status']}. {', '.join(reasons)}."
            eta = rec["eta_awas_min"]
            if eta is not None and eta > 0 and not any("AWAS diperkirakan" in r for r in reasons):
                msg += (f" Perkiraan mencapai AWAS dalam ±{eta:.0f} menit." if eta >= 1
                        else " Diperkirakan mencapai AWAS kurang dari 1 menit lagi!")
        else:
            msg = f"Status turun {prev_status} → {rec['status']}. Ketinggian air {level:.1f} cm."
        notify(db.insert_alert({
            "ts": ts, "device_id": device_id, "type": "STATUS", "status": rec["status"],
            "level_cm": level, "message": msg,
        }))
    return rec, settings


# ======================================================================
#  Pengecekan perangkat offline (dipanggil saat dashboard melakukan polling)
# ======================================================================
def check_offline(devices: list, settings: dict):
    limit_ms = settings["offline_after_s"] * 1000
    for d in devices:
        dev, last_seen = d["device_id"], d["last_seen"]
        if now_ms() - last_seen <= limit_ms:
            continue
        last = db.last_alert(dev, "OFFLINE")
        if last and last["ts"] >= last_seen:
            continue  # sudah pernah diberi alert offline sejak data terakhir
        notify(db.insert_alert({
            "ts": now_ms(), "device_id": dev, "type": "OFFLINE", "status": None,
            "level_cm": None,
            "message": f"Perangkat {dev} tidak mengirim data lebih dari "
                       f"{limit_ms / 1000:.0f} detik (offline).",
        }))


app = FastAPI(title="Flood Monitoring & Early Warning API", version="2.0")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])


# ======================================================================
#  Skema request
# ======================================================================
class ReadingIn(BaseModel):
    device_id: str = Field("esp32-01", max_length=64)
    distance_cm: float = Field(..., description="Jarak mentah HC-SR04 (cm). 0 = timeout")
    rssi: Optional[int] = None
    api_key: Optional[str] = None


class SettingsIn(BaseModel):
    sensor_height_cm: Optional[float] = None
    waspada_cm: Optional[float] = None
    siaga_cm: Optional[float] = None
    awas_cm: Optional[float] = None
    rate_threshold_cm_min: Optional[float] = None
    rate_window_min: Optional[float] = None
    anomaly_jump_cm: Optional[float] = None
    offline_after_s: Optional[float] = None


# ======================================================================
#  Endpoint
# ======================================================================
@app.post("/api/readings", tags=["device"])
def post_reading(body: ReadingIn, x_api_key: Optional[str] = Header(None)):
    """Dipanggil ESP32 setiap interval pengukuran."""
    if DEVICE_API_KEY and (x_api_key or body.api_key) != DEVICE_API_KEY:
        raise HTTPException(401, "API key salah")

    rec, s = process_reading(body.device_id or "esp32-01", body.distance_cm, body.rssi)
    # Respon dibuat datar agar mudah di-parse di ESP32 tanpa library JSON.
    return {
        "ok": True, "status": rec["status"], "level_cm": rec["level_cm"],
        "rate_cm_min": rec["rate_cm_min"], "anomaly": rec["anomaly"],
        "sensor_height_cm": s["sensor_height_cm"], "waspada_cm": s["waspada_cm"],
        "siaga_cm": s["siaga_cm"], "awas_cm": s["awas_cm"],
    }


@app.get("/api/readings", tags=["dashboard"])
def get_readings(minutes: float = 60, device_id: Optional[str] = None,
                 max_points: int = Query(1500, ge=50, le=20000)):
    now = now_ms()
    return db.get_readings_downsampled(now - int(minutes * 60000), now, device_id, max_points)


@app.get("/api/status", tags=["dashboard"])
def get_status(device_id: Optional[str] = None):
    b = db.get_status_bundle(device_id, now_ms() - 24 * 3600 * 1000)
    s, latest = b["settings"], b["latest"]
    check_offline(b["devices"], s)
    online = bool(latest and now_ms() - latest["ts"] <= s["offline_after_s"] * 1000)
    return {
        "latest": latest,
        "online": online,
        "devices": b["devices"],
        "stats_24h": b["stats"],
        "settings": s,
        "telegram": telegram_enabled(),
        "server_time": now_ms(),
    }


@app.get("/api/alerts", tags=["dashboard"])
def get_alerts(limit: int = Query(50, ge=1, le=500), after_id: int = 0):
    """after_id: hanya alert dengan id lebih besar (dipakai polling dashboard)."""
    return db.get_alerts(limit, after_id)


@app.post("/api/alerts/ack-all", tags=["dashboard"])
def ack_all():
    db.ack_all_alerts()
    return {"ok": True}


@app.post("/api/alerts/{alert_id}/ack", tags=["dashboard"])
def ack_alert(alert_id: int):
    db.ack_alert(alert_id)
    return {"ok": True}


@app.get("/api/settings", tags=["dashboard"])
def get_settings():
    return db.get_settings()


@app.put("/api/settings", tags=["dashboard"])
def put_settings(body: SettingsIn):
    merged = db.get_settings()
    merged.update({k: v for k, v in body.model_dump().items() if v is not None})
    if any(v <= 0 for v in merged.values()):
        raise HTTPException(400, "Semua nilai harus lebih dari 0")
    if not (merged["waspada_cm"] < merged["siaga_cm"] < merged["awas_cm"] <= merged["sensor_height_cm"]):
        raise HTTPException(400, "Harus: Waspada < Siaga < Awas ≤ tinggi sensor")
    s = db.update_settings(merged)
    return {"ok": True, "settings": s}


@app.get("/api/export.csv", tags=["dashboard"])
def export_csv(hours: float = 24, device_id: Optional[str] = None):
    rows = db.get_readings(now_ms() - int(hours * 3600000), device_id, 50000)
    buf = io.StringIO()
    cols = ["id", "device_id", "ts", "datetime", "distance_cm", "level_cm", "rate_cm_min", "status",
            "anomaly", "anomaly_note", "pred_15_cm", "pred_30_cm", "eta_awas_min", "confidence", "rssi"]
    w = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    w.writeheader()
    for r in rows:
        r["datetime"] = datetime.fromtimestamp(r["ts"] / 1000, LOCAL_TZ).strftime("%Y-%m-%d %H:%M:%S")
        w.writerow(r)
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=flood_readings.csv"})


@app.get("/", tags=["info"])
def root():
    return {"name": "Flood Monitoring API", "docs": "/docs",
            "database": "turso" if db.USE_TURSO else "sqlite-lokal",
            "telegram": telegram_enabled(), "api_key": bool(DEVICE_API_KEY)}
