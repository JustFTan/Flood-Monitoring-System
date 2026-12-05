"""Analitik: laju kenaikan, klasifikasi risiko, prediksi (AI ringan) dan deteksi anomali.

Metode AI yang dipakai sengaja sederhana dan bisa dijelaskan:
  * Regresi linear berbobot (weighted least squares, bobot eksponensial) pada jendela data terbaru -> laju kenaikan (slope),
    prediksi ketinggian 15/30 menit ke depan, dan estimasi waktu menuju status AWAS.
    R^2 dipakai sebagai tingkat keyakinan prediksi.
  * Deteksi anomali berbasis aturan + statistik: pembacaan di luar jangkauan fisik sensor,
    dan lonjakan terhadap median beberapa pembacaan terakhir (median tahan terhadap noise).
"""
from statistics import median

STATUS_ORDER = ["NORMAL", "WASPADA", "SIAGA", "AWAS"]

HCSR04_MIN_CM = 2.0
HCSR04_MAX_CM = 400.0


def status_rank(status: str) -> int:
    return STATUS_ORDER.index(status) if status in STATUS_ORDER else 0


def distance_to_level(distance_cm: float, settings: dict) -> float:
    level = settings["sensor_height_cm"] - distance_cm
    return max(0.0, min(level, settings["sensor_height_cm"]))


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
    ss_tot = sum(wi * (p[1] - my) ** 2 for wi, p in zip(w, points))
    ss_res = sum(wi * (p[1] - (slope * p[0] + intercept)) ** 2 for wi, p in zip(w, points))
    r2 = 1.0 - ss_res / ss_tot if ss_tot > 0 else 1.0
    return slope, intercept, r2


def compute_trend(history, now_ms: int, current_level: float, settings: dict) -> dict:
    """history: pembacaan valid dalam jendela waktu (dict ts, level_cm), urut lama->baru,
    TIDAK termasuk pembacaan saat ini."""
    pts = [((h["ts"] - now_ms) / 60000.0, h["level_cm"]) for h in history]
    pts.append((0.0, current_level))

    result = {"rate_cm_min": 0.0, "pred_15_cm": None, "pred_30_cm": None,
              "eta_awas_min": None, "confidence": None}

    span_min = pts[-1][0] - pts[0][0]
    # Bobot eksponensial: data terbaru lebih berpengaruh (half-life = 1/8 jendela),
    # sehingga tren cepat bereaksi saat air berbalik naik/turun.
    half_life = max(settings["rate_window_min"] / 8, 0.1)
    weights = [0.5 ** (-x / half_life) for x, _ in pts]
    reg = linear_regression(pts, weights)
    if reg is None or len(pts) < 5 or span_min < 30 / 60:   # butuh >= 5 titik & rentang >= 30 detik
        return result

    slope, intercept, r2 = reg
    h = settings["sensor_height_cm"]
    clamp = lambda v: max(0.0, min(h, v))

    result["rate_cm_min"] = round(slope, 3)
    result["confidence"] = round(max(0.0, r2), 3)
    result["pred_15_cm"] = round(clamp(intercept + slope * 15), 1)
    result["pred_30_cm"] = round(clamp(intercept + slope * 30), 1)

    awas = settings["awas_cm"]
    if current_level >= awas:
        result["eta_awas_min"] = 0.0
    elif slope > 0.05:  # hanya jika benar-benar naik
        eta = (awas - current_level) / slope
        if eta >= 0:
            result["eta_awas_min"] = round(eta, 1)
    return result


MIN_TREND_CONFIDENCE = 0.6


def classify(level_cm: float, rate_cm_min: float, settings: dict, confidence: float = None):
    """Klasifikasi status risiko + alasan.

    Kenaikan cepat hanya dipakai bila tren cukup meyakinkan (R^2 >= 0.6), supaya noise
    sensor pada air yang tenang tidak memicu peringatan palsu."""
    if level_cm >= settings["awas_cm"]:
        status = "AWAS"
    elif level_cm >= settings["siaga_cm"]:
        status = "SIAGA"
    elif level_cm >= settings["waspada_cm"]:
        status = "WASPADA"
    else:
        status = "NORMAL"
    reasons = [f"Ketinggian air {level_cm:.1f} cm"]

    # Kenaikan cepat menaikkan status satu tingkat (peringatan lebih dini)
    trend_ok = confidence is not None and confidence >= MIN_TREND_CONFIDENCE
    if trend_ok and rate_cm_min is not None and rate_cm_min >= settings["rate_threshold_cm_min"] and status != "AWAS":
        status = STATUS_ORDER[status_rank(status) + 1]
        reasons.append(f"naik cepat {rate_cm_min:.2f} cm/menit")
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
