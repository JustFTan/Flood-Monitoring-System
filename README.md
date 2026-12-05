# IoT-Based Flood Monitoring and Early Warning System

Prototipe sistem monitoring ketinggian air dan peringatan dini banjir.

| Lapisan | Teknologi |
|---|---|
| Sensor | HC-SR04 (ultrasonik) |
| Mikrokontroler | ESP32 |
| Protokol komunikasi | WiFi + HTTPS REST (JSON), dashboard diperbarui otomatis (polling 1 detik) |
| Backend | Python **FastAPI** |
| Database | **Turso** (libSQL, kompatibel SQLite) — SQLite lokal saat development |
| Hosting | **Vercel** (frontend & backend, dua project terpisah) |
| Frontend | **Next.js** (React) + Recharts |
| Notifikasi | Dashboard (toast + suara), notifikasi browser, Telegram (opsional) |
| AI (nilai tambah) | Prediksi ketinggian 15/30 menit, estimasi waktu menuju AWAS, deteksi anomali sensor |

---

## 1. Pemenuhan ketentuan tugas

| Ketentuan | Implementasi |
|---|---|
| Pengukuran ketinggian air dengan sensor level | HC-SR04 mengukur jarak ke permukaan air; `ketinggian = tinggi_sensor − jarak`. Median 5 sampel + kompensasi suhu. |
| Pengiriman data real-time | ESP32 → `POST /api/readings` tiap 2 detik (koneksi HTTPS keep-alive); dashboard mengambil data terbaru otomatis tiap 1 detik tanpa refresh. |
| Penyimpanan data historis | Tabel `readings` dan `alerts` di Turso; ekspor CSV 1 jam / 24 jam / 7 hari. |
| Monitoring ketinggian & laju kenaikan | Kartu ketinggian, laju (cm/menit), grafik riwayat 15 mnt – 24 jam, penampang air. |
| Klasifikasi status risiko | NORMAL / WASPADA / SIAGA / AWAS berdasarkan ambang (bisa diubah dari dashboard) + kenaikan cepat menaikkan status 1 tingkat. |
| Notifikasi otomatis | Setiap perubahan status, anomali sensor, dan perangkat offline → alert tersimpan + toast + suara + notifikasi browser + Telegram. |
| AI (opsional) | Ensembel regresi linear + kuadratik (percepatan) + laju 60 detik → prediksi, ETA ke AWAS, eskalasi status berbasis prediksi, tingkat keyakinan (R²); deteksi anomali (di luar jangkauan, timeout, lonjakan). |

---

## 2. Arsitektur

```mermaid
flowchart LR
  S[HC-SR04] -->|echo| E[ESP32]
  E -->|HTTP POST JSON / WiFi| B[FastAPI backend]
  B --> D[(Turso)]
  B -->|status + ambang| E
  F -->|polling status & alert| B
  F -->|REST: riwayat, pengaturan, alert| B
  B -->|Bot API| T[Telegram]
```

Setiap data masuk diproses backend dengan urutan:

1. Hitung ketinggian dari jarak.
2. Cek anomali (timeout, di luar jangkauan 2–400 cm, melebihi tinggi pemasangan, lonjakan terhadap median). Data anomali tetap disimpan tetapi **tidak** dipakai untuk status dan tren.
3. Hitung tren (laju, prediksi, ETA) dengan ensembel regresi berbobot pada jendela 5 menit terakhir.
4. Klasifikasi status.
5. Simpan ke database, buat alert jika status berubah (dashboard mengambilnya lewat polling).
6. Balas ESP32 dengan status dan ambang terbaru (ditampilkan di Serial Monitor dan dipakai saat mode offline).

---

## 3. Struktur proyek

```
flood-monitor/
├── backend/                 # FastAPI + Turso (deploy ke Vercel)
│   ├── main.py              # endpoint API, pemrosesan data, cek offline
│   ├── analytics.py         # laju, klasifikasi, prediksi (AI), deteksi anomali
│   ├── database.py          # skema & query (Turso via HTTP / SQLite lokal)
│   ├── notifier.py          # Telegram
│   ├── envloader.py         # pembaca file .env
│   ├── requirements.txt
│   └── .env.example
├── frontend/                # Next.js dashboard
│   ├── app/                 # layout, halaman, CSS
│   ├── components/          # StatusHero, StatCards, LevelChart, TankGauge, AlertsPanel, ...
│   └── lib/                 # API client, hook real-time, tipe data
├── firmware/
│   └── flood_monitor_esp32/flood_monitor_esp32.ino
└── tools/
    └── simulator.py         # simulasi ESP32 untuk uji tanpa hardware
```

---

## 4. Hardware & wiring

**Komponen:** hanya **ESP32 DevKit** dan **HC-SR04**, plus 4 kabel jumper (dan kabel USB untuk daya).

| HC-SR04 | ESP32 |
|---|---|
| VCC | 5V / VIN |
| GND | GND |
| TRIG | GPIO 5 |
| ECHO | GPIO 18 |

```
   HC-SR04                 ESP32 DevKit
 ┌──────────┐            ┌──────────────┐
 │ VCC  ────┼────────────┤ VIN (5V)     │
 │ TRIG ────┼────────────┤ GPIO 5       │
 │ ECHO ────┼────────────┤ GPIO 18      │
 │ GND  ────┼────────────┤ GND          │
 └──────────┘            └──────────────┘
```

> **Catatan tegangan pin ECHO.** HC-SR04 yang diberi 5V mengeluarkan sinyal ECHO 5V, sedangkan GPIO ESP32 secara resmi hanya untuk 3,3V. Banyak prototipe tetap bekerja jika disambung langsung, tetapi di luar spesifikasi dan berisiko merusak pin dalam jangka panjang. Pilihan tanpa menambah komponen:
> - Jika modul Anda **HC-SR04P / versi 3,3–5V** (biasanya tertulis di belakang modul), sambungkan **VCC ke pin 3V3**. ECHO otomatis keluar 3,3V dan aman.
> - Untuk HC-SR04 biasa, sambung langsung seperti tabel di atas untuk keperluan prototipe/demo.
> - Untuk pemasangan permanen, tambahkan pembagi tegangan (1 kΩ + 2 kΩ) di jalur ECHO.

**Pemasangan sensor:** HC-SR04 dipasang di atas sungai/wadah menghadap tegak lurus ke bawah. Jarak sensor ke dasar = **tinggi sensor** (titik 0 cm ketinggian air). Sisakan minimal 20 cm antara sensor dan level air tertinggi yang mungkin (zona buta HC-SR04 ±2 cm, dan sensor tidak boleh terendam).

---

## 5. Deploy ke Vercel + Turso

Frontend dan backend dideploy sebagai **dua project Vercel** dari repo yang sama (Root Directory berbeda).

### 5.0.1 Buat database Turso

```bash
# install CLI: https://docs.turso.tech/cli/installation  (Windows: lewat WSL)
turso auth login
turso db create flood-monitor            # pilih lokasi dekat, mis. --location sin (Singapura)
turso db show flood-monitor --url        # -> libsql://flood-monitor-xxxx.turso.io
turso db tokens create flood-monitor     # -> token panjang
```

Atau tanpa CLI: buat database di dashboard https://app.turso.tech, lalu salin **URL** dan buat **token** di halaman database.
Tabel dibuat otomatis oleh backend saat request pertama.

### 5.0.2 Deploy backend

1. Push proyek ke GitHub.
2. Vercel → **Add New Project** → pilih repo → **Root Directory: `backend`**. Framework terdeteksi sebagai FastAPI (otomatis memakai `main.py` dan `requirements.txt`).
3. **Environment Variables**:
   - `TURSO_DATABASE_URL` = `libsql://flood-monitor-xxxx.turso.io`
   - `TURSO_AUTH_TOKEN` = token dari langkah sebelumnya
   - opsional: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DEVICE_API_KEY`, `CORS_ORIGINS`
4. Deploy. Cek `https://nama-backend.vercel.app/` → harus menampilkan `"database": "turso"`. Swagger di `/docs`.
5. (Disarankan) Settings → Functions → **Function Region** samakan dengan lokasi Turso (mis. Singapore `sin1`) agar query cepat.

### 5.0.3 Deploy frontend

1. Vercel → **Add New Project** → repo yang sama → **Root Directory: `frontend`** (Next.js terdeteksi otomatis).
2. Environment Variable: `NEXT_PUBLIC_API_URL` = `https://nama-backend.vercel.app` (tanpa `/` di akhir).
3. Deploy. Jika `NEXT_PUBLIC_API_URL` diubah, lakukan **Redeploy** (nilainya ditanam saat build).

### 5.0.4 Arahkan ESP32 ke Vercel

Isi `SERVER_URL` di firmware dengan `https://nama-backend.vercel.app/api/readings` (lihat 5.4). Firmware sudah mendukung HTTPS.

### Catatan serverless

- Tidak ada proses yang berjalan terus, jadi dashboard memakai **polling** (status tiap 1 detik, alert tiap 2,5 detik; berhenti saat tab tidak aktif).
- Alert **OFFLINE** dibuat saat dashboard dibuka/polling (bukan oleh thread latar). Jika tidak ada yang membuka dashboard, alert offline baru tercatat ketika dashboard dibuka lagi.
- Request pertama setelah lama tidak dipakai bisa lambat 1–3 detik (*cold start*); firmware memakai timeout 8 detik.

---

## 5b. Menjalankan lokal (development)

### 5.1 Backend (FastAPI)

Butuh Python 3.10+.

```bash
cd backend
python -m venv venv
# Windows:  venv\Scripts\activate
# Linux/Mac: source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

- Dokumentasi API interaktif (Swagger): http://localhost:8000/docs
- File database `flood.db` dibuat otomatis di folder `backend/`.
- `--host 0.0.0.0` wajib agar ESP32 di jaringan WiFi yang sama bisa mengakses.

### 5.2 Frontend (Next.js)

Butuh Node.js 20.9+.

```bash
cd frontend
npm install
npm run dev        # mode pengembangan
# atau untuk demo yang lebih ringan:
npm run build && npm start
```

Buka http://localhost:3000. Dashboard otomatis menghubungi backend di `http://<host yang sama>:8000`, jadi dari HP di jaringan yang sama cukup buka `http://<IP-laptop>:3000`. Jika backend di komputer lain, salin `.env.example` menjadi `.env.local` lalu isi `NEXT_PUBLIC_API_URL`.

### 5.3 Uji tanpa hardware (simulator)

Dengan backend & frontend berjalan:

```bash
cd tools
python simulator.py              # skenario: normal → naik perlahan → naik cepat → puncak → surut
python simulator.py --loop       # ulang terus
```

Simulator juga sesekali mengirim pembacaan error (timeout / lonjakan) untuk menguji deteksi anomali. Waktu dalam simulator dipercepat, jadi laju kenaikannya jauh lebih tinggi dari kondisi nyata.

### 5.4 Firmware ESP32

1. Arduino IDE → *Preferences* → *Additional Boards Manager URLs*:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
2. *Boards Manager* → install **esp32 by Espressif Systems**.
3. Buka `firmware/flood_monitor_esp32/flood_monitor_esp32.ino`, ubah bagian konfigurasi:
   ```cpp
   const char* WIFI_SSID  = "NAMA_WIFI";
   const char* WIFI_PASS  = "PASSWORD_WIFI";
   const char* SERVER_URL = "https://nama-backend.vercel.app/api/readings"; // backend Vercel
   // atau lokal: "http://192.168.1.10:8000/api/readings"  (IP laptop backend)
   ```
   Cek IP laptop dengan `ipconfig` (Windows) atau `ip addr` / `ifconfig` (Linux/Mac). **Jangan pakai `localhost`**, karena bagi ESP32 itu berarti dirinya sendiri.
4. Board: **ESP32 Dev Module**, pilih port, Upload.
5. Buka Serial Monitor (115200 baud) untuk melihat pembacaan dan status. Contoh:
   ```
   [DATA] jarak=36.8 cm  level=63.2 cm  laju=+1.40 cm/mnt  status=SIAGA
   ```
   Saat server tidak terjangkau, ESP32 tetap mengukur dan menghitung status secara lokal (`[LOKAL] ...`), lalu kembali online otomatis.

Tidak perlu library tambahan, cukup `WiFi.h` dan `HTTPClient.h` bawaan core ESP32.

### 5.5 Kalibrasi

1. Pasang sensor pada posisi final dengan wadah/sungai dalam kondisi kering atau pada level referensi.
2. Lihat nilai **jarak sensor** di kartu "Ketinggian Air" pada dashboard (atau di Serial Monitor).
3. Masukkan nilai itu ke **Tinggi sensor dari dasar** di panel Pengaturan.
4. Atur batas WASPADA / SIAGA / AWAS sesuai kondisi lokasi (misal untuk ember 30 cm: 10 / 18 / 24 cm).
5. Untuk demo cepat dengan ember (air dituang dalam hitungan detik), kecilkan **Jendela analisis tren** menjadi 1–2 menit agar laju & prediksi lebih cepat bereaksi. Untuk sungai sungguhan, 5–15 menit lebih stabil terhadap riak.

---

## 6. Klasifikasi status risiko

| Status | Kondisi (default, bisa diubah) | Tindakan |
|---|---|---|
| NORMAL | ketinggian < 40 cm | Pemantauan rutin |
| WASPADA | 40 – < 60 cm | Pantau, siapkan barang penting |
| SIAGA | 60 – < 80 cm | Amankan barang, siapkan evakuasi |
| AWAS | ≥ 80 cm | Evakuasi segera |

**Aturan eskalasi (sensitivitas tinggi):** bila tren cukup meyakinkan (R² ≥ 0,4, minimal 3 titik dalam 10 detik) dan air sedang naik, status dinaikkan satu tingkat jika:

- laju ≥ *laju kenaikan cepat* (default 1 cm/menit), **atau**
- prediksi 15 menit sudah melewati ambang status berikutnya.

Selain itu, bila AWAS diperkirakan tercapai ≤ 10 menit lagi, status minimal SIAGA. Contoh: 45 cm tapi naik 3 cm/menit → SIAGA; 36 cm naik 0,5 cm/menit (prediksi 15 menit 43 cm) → WASPADA. Pada air diam, uji simulasi menunjukkan alarm palsu < 0,5% walau noise sensor ±1,5 cm.

Semua ambang disimpan di tabel `settings` dan langsung dikirim ke ESP32 di setiap respons.

---

## 7. Fitur AI (nilai tambah)

**a. Prediksi ketinggian & estimasi waktu menuju AWAS.** Ensembel tiga model dihitung pada data valid dalam jendela 5 menit terakhir (bobot eksponensial, half-life ⅛ jendela, sehingga data terbaru lebih berpengaruh):

1. **Regresi linear berbobot** (*weighted least squares*) — tren utama.
2. **Regresi kuadratik berbobot** — mendeteksi *percepatan* kenaikan (banjir bandang). Dipakai hanya jika air naik makin cepat dan fit-nya lebih baik daripada linear; percepatan diredam (*damped*) agar proyeksi 30 menit tidak berlebihan.
3. **Laju jangka pendek 60 detik** — bereaksi dalam ±1 menit saat air tiba-tiba mulai naik.

Model yang dipakai adalah yang memberi kenaikan paling besar di antara model yang meyakinkan (prinsip *early warning*: lebih baik waspada lebih awal).

- Laju kenaikan = kemiringan (slope) saat ini, dalam cm/menit.
- Prediksi = proyeksi model ke +15 dan +30 menit, dibatasi 0 hingga tinggi sensor.
- ETA AWAS = waktu hingga proyeksi mencapai batas AWAS (memperhitungkan percepatan), hanya jika air sedang naik.
- Keyakinan = R² model terpilih (0–100%). Nilai rendah berarti data fluktuatif dan prediksi kurang andal.

**b. Deteksi anomali sensor.** Sebuah pembacaan ditandai anomali jika:

- sensor timeout (tidak ada pantulan, jarak 0),
- di luar jangkauan HC-SR04 (< 2 cm atau > 400 cm),
- jarak melebihi tinggi pemasangan + 10 cm,
- melonjak lebih dari 25 cm dari **median** 5 pembacaan valid terakhir. Median dipakai karena tahan terhadap noise. Jika 3 pembacaan berturut-turut konsisten di level baru, perubahan dianggap nyata dan diterima kembali.

Data anomali tetap disimpan (kolom `anomaly`, `anomaly_note`) untuk audit, ditampilkan sebagai tanda ✕ di grafik, dan memicu alert (maksimal 1 per 5 menit).

Metode ini sengaja dipilih karena ringan, tidak butuh data latih, dan bisa dijelaskan saat presentasi. Untuk pengembangan lanjut, data CSV historis bisa dipakai melatih model seperti LSTM, Prophet, atau Isolation Forest.

---

## 8. Notifikasi

| Kanal | Cara mengaktifkan |
|---|---|
| Dashboard (daftar alert + toast) | Otomatis |
| Suara peringatan | Klik tombol **🔕 Suara mati** di header (browser butuh klik dulu sebelum boleh memutar suara) |
| Notifikasi browser | Klik **Aktifkan notifikasi browser** lalu izinkan |
| Telegram | Lihat di bawah |

**Setup Telegram:**

1. Chat **@BotFather** di Telegram → `/newbot` → salin token.
2. Kirim pesan apa saja ke bot Anda, lalu buka `https://api.telegram.org/bot<TOKEN>/getUpdates` dan salin `chat.id`.
3. Salin `backend/.env.example` menjadi `backend/.env`, isi `TELEGRAM_BOT_TOKEN` dan `TELEGRAM_CHAT_ID`, lalu restart backend.

Jenis alert:

- **STATUS**: status naik atau turun (contoh: "Status naik WASPADA → SIAGA … Perkiraan mencapai AWAS dalam ±6 menit").
- **ANOMALY**: pembacaan sensor tidak wajar.
- **OFFLINE**: perangkat tidak mengirim data lebih dari 15 detik.

---

## 9. API

| Method | Endpoint | Keterangan |
|---|---|---|
| POST | `/api/readings` | Data dari ESP32. Body: `{"device_id":"esp32-01","distance_cm":72.4,"rssi":-60}` |
| GET | `/api/readings?minutes=60&device_id=&max_points=1500` | Riwayat (otomatis di-*downsample* untuk rentang panjang) |
| GET | `/api/status` | Data terbaru, status online, daftar perangkat, statistik 24 jam, pengaturan |
| GET | `/api/alerts?limit=50&after_id=0` | Daftar notifikasi |
| POST | `/api/alerts/{id}/ack` · `/api/alerts/ack-all` | Tandai notifikasi dibaca |
| GET / PUT | `/api/settings` | Baca / ubah ambang batas |
| GET | `/api/export.csv?hours=24` | Unduh data historis CSV |

Contoh respons ke ESP32:

```json
{"ok":true,"status":"SIAGA","level_cm":63.2,"rate_cm_min":1.4,"anomaly":0,
 "sensor_height_cm":100.0,"waspada_cm":40.0,"siaga_cm":60.0,"awas_cm":80.0}
```

Tes manual tanpa ESP32:

```bash
curl -X POST http://localhost:8000/api/readings -H "Content-Type: application/json" \
     -d '{"device_id":"esp32-01","distance_cm":55}'
```

---

## 10. Skema database (Turso / SQLite)

**readings:** `id, device_id, ts (epoch ms), distance_cm, level_cm, rate_cm_min, status, anomaly, anomaly_note, pred_15_cm, pred_30_cm, eta_awas_min, confidence, rssi`

**alerts:** `id, ts, device_id, type (STATUS/ANOMALY/OFFLINE), status, level_cm, message, acknowledged`

**settings:** `key, value`. Isinya: `sensor_height_cm, waspada_cm, siaga_cm, awas_cm, rate_threshold_cm_min, rate_window_min, anomaly_jump_cm, offline_after_s`.

Lihat isi database Turso lewat `turso db shell flood-monitor` atau dashboard app.turso.tech. Untuk SQLite lokal, pakai [DB Browser for SQLite](https://sqlitebrowser.org/).

---

## 11. Troubleshooting

| Masalah | Solusi |
|---|---|
| ESP32 `[HTTP] Gagal (-1)` | Pastikan ESP32 & laptop di WiFi yang sama, `SERVER_URL` memakai IP laptop, backend dijalankan dengan `--host 0.0.0.0`, dan izinkan port 8000 di Windows Firewall. |
| Jarak selalu 0 / timeout | Cek kabel ECHO (GPIO 18) & TRIG (GPIO 5). HC-SR04 biasa butuh VCC 5V (pin VIN); jika dipasang ke 3V3 sering tidak terbaca, kecuali versi HC-SR04P. |
| Pembacaan loncat-loncat | Pastikan sensor tegak lurus ke permukaan air, jauh dari dinding wadah; permukaan bergelombang bisa dikurangi dengan pipa peredam (stilling well). |
| Dashboard "Tidak dapat terhubung ke backend" | Backend belum jalan atau beda host; atur `NEXT_PUBLIC_API_URL` di `frontend/.env.local`. |
| Status langsung WASPADA/SIAGA padahal air rendah | Periksa nilai *Tinggi sensor dari dasar* (kalibrasi). |
| Grafik kosong | Pilih rentang waktu yang lebih panjang, atau perangkat belum mengirim data. |
