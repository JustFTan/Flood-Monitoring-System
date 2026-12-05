"""Analitik: laju kenaikan, klasifikasi risiko, prediksi (AI ringan) dan deteksi anomali.

Metode AI yang dipakai sengaja ringan dan bisa dijelaskan, disetel untuk SENSITIVITAS TINGGI
(peringatan sedini mungkin) tanpa membuat noise sensor memicu alarm palsu:

  * Ensembel tiga model pada data valid di jendela tren:
      1. Regresi linear berbobot (weighted least squares, bobot eksponensial) -> tren utama.
      2. Regresi kuadratik berbobot -> mendeteksi PERCEPATAN kenaikan air (banjir bandang).
         Dipakai hanya bila air naik, makin cepat, dan fit-nya lebih baik dari linear.
         Percepatan dibatasi (damped) agar ekstrapolasi 30 menit tidak meledak.
      3. Laju jangka pendek (60 detik terakhir) -> bereaksi cepat saat air mendadak naik.
    Laju yang dipakai adalah yang paling "waspada" di antara model yang meyakinkan.
  * Prediksi ketinggian 15/30 menit, estimasi waktu menuju AWAS, keyakinan = R^2 model terpilih.
  * Klasifikasi: status naik satu tingkat bila laju kenaikan cepat ATAU prediksi 15 menit sudah
    melewati ambang status berikutnya; minimal SIAGA bila AWAS diperkirakan <= 10 menit lagi.
  * Deteksi anomali berbasis aturan + statistik: pembacaan di luar jangkauan fisik sensor,
    dan lonjakan terhadap median beberapa pembacaan terakhir (median tahan terhadap noise).
"""
from statistics import median

STATUS_ORDER = ["NORMAL", "WASPADA", "SIAGA", "AWAS"]

HCSR04_MIN_CM = 2.0
HCSR04_MAX_CM = 400.0

MIN_POINTS = 3            # titik minimum untuk tren
MIN_SPAN_MIN = 10 / 60    # rentang waktu minimum (10 detik)
SHORT_WINDOW_MIN = 1.0    # jendela laju jangka pendek
MIN_TREND_CONFIDENCE = 0.4
RISING_EPS = 0.02         # cm/menit: di bawah ini dianggap tidak naik
EARLY_AWAS_MIN = 10.0     # AWAS diperkirakan <= ini -> minimal SIAGA


def status_rank(status: str) -> int:
    return STATUS_ORDER.index(status) if status in STATUS_ORDER else 0


def level_status(level_cm: float, settings: dict) -> str:
    if level_cm >= settings["awas_cm"]:
        return "AWAS"
    if level_cm >= settings["siaga_cm"]:
        return "SIAGA"
    if level_cm >= settings["waspada_cm"]:
        return "WASPADA"
    return "NORMAL"


def distance_to_level(distance_cm: float, settings: dict) -> float:
    level = settings["sensor_height_cm"] - distance_cm
    return max(0.0, min(level, settings["sensor_height_cm"]))


def _r2(points, w, predict):
    sw = sum(w)
    my = sum(wi * p[1] for wi, p in zip(w, points)) / sw
    ss_tot = sum(wi * (p[1] - my) ** 2 for wi, p in zip(w, points))
    ss_res = sum(wi * (p[1] - predict(p[0])) ** 2 for wi, p in zip(w, points))
    # Air yang benar-benar diam (ss_tot ~ 0) -> model "datar" sempurna.
    if ss_tot < 1e-9:
        return 1.0
    return max(0.0, 1.0 - ss_res / ss_tot)


def linear_regression(points, weights=None):
    """Weighted least squares. points: list (x_menit, y_cm). Return (slope, intercept, r2) atau None."""
    n = len(points)
    if n < 3:
        return None
    w = weights or [1.0] * n
    sw = sum(w)
    mx = sum(wi * p[0] for wi, p in zip(w, points)) / sw
    my = sum(wi * p[1] for wi, p in zip(w, points)) / sw
    sxx = sum(wi * (p[0] - mx) ** 2 for wi, p in zip(w, points))
    if sxx == 0:
        return None
    sxy = sum(wi * (p[0] - mx) * (p[1] - my) for wi, p in zip(w, points))
    slope = sxy / sxx
    intercept = my - slope * mx
    return slope, intercept, _r2(points, w, lambda x: intercept + slope * x)


def quadratic_regression(points, weights):
    """Weighted least squares y = c + b*x + q*x^2. Return (c, b, q, r2) atau None."""
    if len(points) < 6:
        return None
    # matriks normal 3x3 (sum w*x^k)
    s = [sum(wi * p[0] ** k for wi, p in zip(weights, points)) for k in range(5)]
    t = [sum(wi * p[1] * p[0] ** k for wi, p in zip(weights, points)) for k in range(3)]
    a = [[s[0], s[1], s[2], t[0]],
         [s[1], s[2], s[3], t[1]],
         [s[2], s[3], s[4], t[2]]]
    # eliminasi Gauss dengan pivot parsial
    for col in range(3):
        piv = max(range(col, 3), key=lambda r: abs(a[r][col]))
        if abs(a[piv][col]) < 1e-12:
            return None
        a[col], a[piv] = a[piv], a[col]
        for r in range(3):
            if r != col:
                f = a[r][col] / a[col][col]
                for k in range(col, 4):
                    a[r][k] -= f * a[col][k]
    c, b, q = (a[i][3] / a[i][i] for i in range(3))
    return c, b, q, _r2(points, weights, lambda x: c + b * x + q * x * x)


def compute_trend(history, now_ms: int, current_level: float, settings: dict) -> dict:
    """history: pembacaan valid dalam jendela waktu (dict ts, level_cm), urut lama->baru,
    TIDAK termasuk pembacaan saat ini. Sumbu x = menit relatif terhadap sekarang (x=0)."""
    pts = [((h["ts"] - now_ms) / 60000.0, h["level_cm"]) for h in history]
    pts.append((0.0, current_level))

    result = {"rate_cm_min": 0.0, "pred_15_cm": None, "pred_30_cm": None,
              "eta_awas_min": None, "confidence": None}

    span_min = pts[-1][0] - pts[0][0]
    if len(pts) < MIN_POINTS or span_min < MIN_SPAN_MIN:
        return result

    # Bobot eksponensial: data terbaru lebih berpengaruh (half-life = 1/8 jendela, min 15 detik).
    half_life = max(settings["rate_window_min"] / 8, 0.25)
    weights = [0.5 ** (-x / half_life) for x, _ in pts]

    lin = linear_regression(pts, weights)
    if lin is None:
        return result
    slope, base, conf = lin  # base = ketinggian hasil fit pada x=0 (sekarang)
    q = 0.0                  # koefisien kuadratik (percepatan/2) yang dipakai

    # --- Model 2: kuadratik, hanya untuk kenaikan yang makin cepat ---
    quad = quadratic_regression(pts, weights) if span_min >= 1.0 else None
    if quad:
        c2, b2, q2, r2q = quad
        if b2 > RISING_EPS and q2 > 0 and r2q >= MIN_TREND_CONFIDENCE and r2q >= conf + 0.03:
            # damping: kontribusi percepatan dalam 30 menit tidak boleh melebihi kontribusi laju
            slope, base, conf = b2, c2, r2q
            q = min(q2, b2 / 30.0)

    # --- Model 3: laju jangka pendek (respons cepat terhadap kenaikan mendadak) ---
    short = [p for p in pts if p[0] >= -SHORT_WINDOW_MIN]
    if len(short) >= MIN_POINTS and short[-1][0] - short[0][0] >= MIN_SPAN_MIN:
        sr = linear_regression(short)
        if sr and sr[2] >= MIN_TREND_CONFIDENCE and sr[0] > slope and sr[0] > RISING_EPS:
            slope, base, conf, q = sr[0], sr[1], sr[2], 0.0

    h = settings["sensor_height_cm"]
    clamp = lambda v: max(0.0, min(h, v))
    # Prediksi berangkat dari ketinggian aktual (bukan nilai fit) agar tidak tertinggal saat air naik cepat;
    # rata-rata dengan nilai fit meredam noise satu pembacaan.
    anchor = (current_level + base) / 2
    predict = lambda t: anchor + slope * t + q * t * t

    result["rate_cm_min"] = round(slope, 3)
    result["confidence"] = round(conf, 3)
    result["pred_15_cm"] = round(clamp(predict(15)), 1)
    result["pred_30_cm"] = round(clamp(predict(30)), 1)

    awas = settings["awas_cm"]
    if current_level >= awas:
        result["eta_awas_min"] = 0.0
    elif slope > RISING_EPS:
        gap = awas - anchor
        if gap <= 0:
            eta = 0.0
        elif q > 0:   # selesaikan q*t^2 + slope*t - gap = 0 (akar positif)
            eta = (-slope + (slope * slope + 4 * q * gap) ** 0.5) / (2 * q)
        else:
            eta = gap / slope
        result["eta_awas_min"] = round(eta, 1)
    return result


def classify(level_cm: float, trend: dict, settings: dict):
    """Klasifikasi status risiko + alasan.

    Eskalasi (naik satu tingkat) memakai tren hanya bila cukup meyakinkan
    (R^2 >= MIN_TREND_CONFIDENCE), supaya noise sensor pada air tenang tidak memicu peringatan palsu."""
    status = level_status(level_cm, settings)
    reasons = [f"Ketinggian air {level_cm:.1f} cm"]
    if status == "AWAS":
        return status, reasons

    rate = trend.get("rate_cm_min") or 0.0
    conf = trend.get("confidence")
    if conf is None or conf < MIN_TREND_CONFIDENCE or rate <= RISING_EPS:
        return status, reasons

    escalate = False
    if rate >= settings["rate_threshold_cm_min"]:
        escalate = True
        reasons.append(f"naik cepat {rate:.2f} cm/menit")

    p15 = trend.get("pred_15_cm")
    if p15 is not None and status_rank(level_status(p15, settings)) > status_rank(status):
        escalate = True
        reasons.append(f"diprediksi {p15:.1f} cm ({level_status(p15, settings)}) dalam 15 menit")

    if escalate:
        status = STATUS_ORDER[status_rank(status) + 1]

    eta = trend.get("eta_awas_min")
    if eta is not None and 0 < eta <= EARLY_AWAS_MIN and status_rank(status) < status_rank("SIAGA"):
        status = "SIAGA"
        reasons.append(f"AWAS diperkirakan ±{max(eta, 1):.0f} menit lagi")
    return status, reasons


def detect_anomaly(distance_cm: float, level_cm: float, recent_valid_levels, recent_raw, settings: dict):
    """Return (is_anomaly, note).

    recent_valid_levels : ketinggian dari beberapa pembacaan valid terakhir
    recent_raw          : beberapa pembacaan mentah terakhir (dict level_cm, anomaly, anomaly_note)
    """
    if distance_cm <= 0:
        return True, "Sensor tidak menerima pantulan (timeout / kabel echo)"
    if distance_cm < HCSR04_MIN_CM or distance_cm > HCSR04_MAX_CM:
        return True, f"Di luar jangkauan HC-SR04 ({distance_cm:.1f} cm)"
    if distance_cm > settings["sensor_height_cm"] + 10:
        return True, f"Jarak {distance_cm:.1f} cm melebihi tinggi pemasangan sensor"

    if len(recent_valid_levels) >= 3:
        ref = median(recent_valid_levels[-5:])
        jump = abs(level_cm - ref)
        if jump > settings["anomaly_jump_cm"]:
            # Jika 2 pembacaan sebelumnya juga "lonjakan" dan nilainya konsisten dengan
            # pembacaan sekarang, berarti perubahannya nyata -> terima sebagai data valid.
            last2 = recent_raw[-2:]
            consistent = (
                len(last2) == 2
                and all(r["anomaly"] and (r["anomaly_note"] or "").startswith("Lonjakan") for r in last2)
                and all(abs(r["level_cm"] - level_cm) <= settings["anomaly_jump_cm"] / 2 for r in last2)
            )
            if not consistent:
                return True, f"Lonjakan mendadak {jump:.1f} cm dari median pembacaan terakhir"
    return False, None
