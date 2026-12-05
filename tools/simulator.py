"""
Simulator ESP32 + HC-SR04 — untuk menguji backend & dashboard tanpa hardware.

Contoh:
    python simulator.py                         # skenario banjir, kirim tiap 1 detik
    python simulator.py --interval 2 --device esp32-02
    python simulator.py --url http://192.168.1.10:8000 --sensor-height 100

Skenario: air normal -> naik perlahan -> naik cepat -> puncak -> surut,
dengan noise acak dan sesekali pembacaan anomali (timeout / lonjakan).

Catatan: waktu di simulator dipercepat (kenaikan puluhan cm/menit). Tren dihitung dari
jendela beberapa menit, jadi laju butuh ±1 menit untuk "mengejar" saat air berhenti naik.
Untuk demo cepat, kecilkan "Jendela analisis tren" di dashboard menjadi 1–2 menit.
"""
import argparse
import json
import random
import time
import urllib.request

# (nama fase, jumlah langkah, perubahan ketinggian per langkah dalam cm)
SCENARIO = [
    ("normal", 30, 0.0),
    ("naik perlahan", 40, 0.35),
    ("naik cepat", 40, 0.9),
    ("puncak", 90, 0.0),
    ("surut", 120, -0.6),
]


def post(url, payload, api_key=None):
    req = urllib.request.Request(
        url + "/api/readings",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json", **({"X-API-Key": api_key} if api_key else {})},
    )
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:8000")
    ap.add_argument("--device", default="esp32-01")
    ap.add_argument("--interval", type=float, default=1.0, help="detik antar pengiriman")
    ap.add_argument("--sensor-height", type=float, default=100.0, help="sama dengan pengaturan di dashboard")
    ap.add_argument("--start-level", type=float, default=15.0)
    ap.add_argument("--api-key", default=None)
    ap.add_argument("--loop", action="store_true", help="ulangi skenario terus-menerus")
    args = ap.parse_args()

    level = args.start_level
    while True:
        for phase, steps, delta in SCENARIO:
            for _ in range(steps):
                level = max(0.0, min(args.sensor_height - 5, level + delta))
                distance = args.sensor_height - level + random.gauss(0, 0.4)

                r = random.random()
                if r < 0.01:
                    distance = 0.0                     # timeout sensor
                elif r < 0.02:
                    distance -= random.uniform(30, 50)  # pantulan palsu (lonjakan)

                payload = {"device_id": args.device, "distance_cm": round(distance, 1),
                           "rssi": random.randint(-75, -50)}
                try:
                    res = post(args.url, payload, args.api_key)
                    flag = " [ANOMALI]" if res.get("anomaly") else ""
                    print(f"[{phase:13}] jarak={distance:6.1f}cm  level={res['level_cm']:6.1f}cm  "
                          f"laju={res['rate_cm_min']:+6.2f}cm/mnt  status={res['status']}{flag}")
                except Exception as e:
                    print(f"Gagal kirim: {e}")
                time.sleep(args.interval)
        if not args.loop:
            break


if __name__ == "__main__":
    main()
