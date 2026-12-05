/*
 * IoT-Based Flood Monitoring and Early Warning System
 * Firmware ESP32 + Sensor Ultrasonik HC-SR04
 *
 * Alur:
 *   1. Ukur jarak sensor -> permukaan air (median 5 sampel, kompensasi suhu).
 *   2. Kirim ke backend FastAPI (Vercel, HTTPS) via POST (JSON) setiap SEND_INTERVAL_MS.
 *   3. Terima status risiko dari server dan tampilkan di Serial Monitor.
 *   4. Jika server/WiFi tidak tersedia -> klasifikasi lokal dengan ambang terakhir
 *      yang diterima dari server (mode offline) dan tampilkan di Serial Monitor.
 *
 * Komponen: hanya ESP32 + HC-SR04. Semua peringatan (dashboard, browser, Telegram)
 * dikirim oleh backend.
 *
 * Board  : ESP32 Dev Module (Arduino core 2.x / 3.x)
 * Library: hanya bawaan core ESP32 (WiFi.h, WiFiClientSecure.h, HTTPClient.h) — tidak perlu install apa pun.
 *
 * Wiring (lihat README untuk diagram):
 *   HC-SR04 VCC  -> 5V (VIN)
 *   HC-SR04 GND  -> GND
 *   HC-SR04 TRIG -> GPIO 5
 *   HC-SR04 ECHO -> GPIO 18   (ECHO keluar 5V, lihat catatan tegangan di README)
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>

// ======================= KONFIGURASI =======================
const char* WIFI_SSID   = "NAMA_WIFI";
const char* WIFI_PASS   = "PASSWORD_WIFI";
// URL backend di Vercel (https). Untuk backend lokal bisa juga "http://192.168.1.10:8000/api/readings"
const char* SERVER_URL  = "https://NAMA-BACKEND.vercel.app/api/readings";
const char* DEVICE_ID   = "esp32-01";
const char* API_KEY     = "";            // isi jika backend memakai DEVICE_API_KEY

const unsigned long SEND_INTERVAL_MS = 2000;  // interval pengukuran & pengiriman (koneksi HTTPS dipakai ulang -> cepat)
const float AIR_TEMP_C = 28.0;                // suhu udara rata-rata (kompensasi kecepatan suara)

// ========================== PIN ============================
const int PIN_TRIG   = 5;
const int PIN_ECHO   = 18;

// ============ Ambang batas (di-update dari server) ==========
// Nilai awal sama dengan default backend; akan ditimpa respons server.
float sensorHeight = 100.0;
float thWaspada = 40.0, thSiaga = 60.0, thAwas = 80.0;

enum Status { NORMAL, WASPADA, SIAGA, AWAS };
Status currentStatus = NORMAL;
bool   offlineMode   = true;
unsigned long lastSend = 0;

// ===================== SENSOR HC-SR04 =====================
float soundSpeedCmPerUs() {
  // v = 331.3 + 0.606*T (m/s)  ->  cm/us
  return (331.3 + 0.606 * AIR_TEMP_C) / 10000.0;
}

// Satu pengukuran. Return 0 jika timeout (tidak ada pantulan).
float readOnce() {
  digitalWrite(PIN_TRIG, LOW);
  delayMicroseconds(3);
  digitalWrite(PIN_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(PIN_TRIG, LOW);
  unsigned long dur = pulseIn(PIN_ECHO, HIGH, 30000UL);  // timeout 30 ms (~5 m)
  if (dur == 0) return 0;
  return dur * soundSpeedCmPerUs() / 2.0;
}

// Median dari N sampel valid -> tahan terhadap pantulan palsu/riak air.
float readDistanceCm() {
  const int N = 5;
  float s[N];
  int n = 0;
  for (int i = 0; i < N; i++) {
    float d = readOnce();
    if (d >= 2.0 && d <= 400.0) s[n++] = d;
    delay(50);  // jeda antar ping agar gema sebelumnya hilang
  }
  if (n == 0) return 0;  // semua timeout -> server akan menandai anomali
  // insertion sort
  for (int i = 1; i < n; i++) {
    float k = s[i]; int j = i - 1;
    while (j >= 0 && s[j] > k) { s[j + 1] = s[j]; j--; }
    s[j + 1] = k;
  }
  return s[n / 2];
}

// ===================== STATUS =====================
Status parseStatus(const String& s) {
  if (s == "AWAS") return AWAS;
  if (s == "SIAGA") return SIAGA;
  if (s == "WASPADA") return WASPADA;
  return NORMAL;
}

const char* statusName(Status s) {
  switch (s) {
    case AWAS: return "AWAS";
    case SIAGA: return "SIAGA";
    case WASPADA: return "WASPADA";
    default: return "NORMAL";
  }
}

Status localClassify(float level) {
  if (level >= thAwas) return AWAS;
  if (level >= thSiaga) return SIAGA;
  if (level >= thWaspada) return WASPADA;
  return NORMAL;
}

// ===================== JSON sederhana =====================
// Respons server berbentuk datar, jadi cukup cari "key": tanpa library tambahan.
bool jsonNumber(const String& body, const char* key, float& out) {
  String k = String("\"") + key + "\"";
  int i = body.indexOf(k);
  if (i < 0) return false;
  i = body.indexOf(':', i);
  if (i < 0) return false;
  out = body.substring(i + 1).toFloat();
  return true;
}

String jsonString(const String& body, const char* key) {
  String k = String("\"") + key + "\"";
  int i = body.indexOf(k);
  if (i < 0) return "";
  i = body.indexOf('"', body.indexOf(':', i) + 1);
  int j = body.indexOf('"', i + 1);
  return (i < 0 || j < 0) ? "" : body.substring(i + 1, j);
}

// ===================== JARINGAN =====================
unsigned long lastWifiAttempt = 0;

// Dipanggil sekali di setup(): menunggu koneksi maksimal 10 detik.
void connectWifiBlocking() {
  Serial.printf("[WiFi] Menghubungkan ke %s", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  lastWifiAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - lastWifiAttempt < 10000) {
    delay(300);
    Serial.print('.');
  }
  if (WiFi.status() == WL_CONNECTED)
    Serial.printf("\n[WiFi] Terhubung, IP %s, RSSI %d dBm\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
  else
    Serial.println("\n[WiFi] Gagal, lanjut mode offline (coba lagi tiap 15 detik)");
}

// Dipanggil di loop(): TIDAK memblokir, supaya pengukuran & alarm lokal tetap jalan.
void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiAttempt < 15000) return;
  lastWifiAttempt = millis();
  Serial.println("[WiFi] Terputus, mencoba menyambung ulang...");
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
}

bool sendReading(float distance) {
  if (WiFi.status() != WL_CONNECTED) return false;

  // HTTPS tanpa verifikasi sertifikat (cukup untuk prototipe; data tetap terenkripsi).
  // Client & HTTPClient statis + setReuse(true): koneksi TLS tetap terbuka (keep-alive),
  // jadi handshake HTTPS (1-2 detik) hanya terjadi sekali -> data sampai jauh lebih cepat.
  static WiFiClientSecure secureClient;
  static WiFiClient plainClient;
  static HTTPClient http;
  static bool inited = false;
  bool https = strncmp(SERVER_URL, "https", 5) == 0;
  if (!inited) {
    secureClient.setInsecure();
    http.setReuse(true);
    http.setTimeout(8000);       // beri waktu untuk cold start serverless
    http.setConnectTimeout(5000);
    inited = true;
  }

  if (https) http.begin(secureClient, SERVER_URL);
  else       http.begin(plainClient, SERVER_URL);
  http.addHeader("Content-Type", "application/json");
  if (strlen(API_KEY) > 0) http.addHeader("X-API-Key", API_KEY);

  char payload[160];
  snprintf(payload, sizeof(payload),
           "{\"device_id\":\"%s\",\"distance_cm\":%.1f,\"rssi\":%d}",
           DEVICE_ID, distance, WiFi.RSSI());

  int code = http.POST(payload);
  if (code != 200) {
    Serial.printf("[HTTP] Gagal (%d): %s\n", code, http.errorToString(code).c_str());
    http.end();
    if (code < 0) { secureClient.stop(); plainClient.stop(); }  // koneksi rusak -> buka baru berikutnya
    return false;
  }
  String body = http.getString();
  http.end();

  String st = jsonString(body, "status");
  if (st.length()) currentStatus = parseStatus(st);
  jsonNumber(body, "sensor_height_cm", sensorHeight);
  jsonNumber(body, "waspada_cm", thWaspada);
  jsonNumber(body, "siaga_cm", thSiaga);
  jsonNumber(body, "awas_cm", thAwas);

  float level = 0, rate = 0;
  jsonNumber(body, "level_cm", level);
  jsonNumber(body, "rate_cm_min", rate);
  Serial.printf("[DATA] jarak=%.1f cm  level=%.1f cm  laju=%+.2f cm/mnt  status=%s%s\n",
                distance, level, rate, st.c_str(),
                body.indexOf("\"anomaly\":1") >= 0 ? "  [ANOMALI]" : "");
  return true;
}

// ===================== SETUP & LOOP =====================
void setup() {
  Serial.begin(115200);
  pinMode(PIN_TRIG, OUTPUT);
  pinMode(PIN_ECHO, INPUT);
  digitalWrite(PIN_TRIG, LOW);

  Serial.println("\n=== Flood Monitoring ESP32 + HC-SR04 ===");
  connectWifiBlocking();
}

void loop() {
  if (millis() - lastSend >= SEND_INTERVAL_MS) {
    lastSend = millis();
    ensureWifi();

    float distance = readDistanceCm();
    bool ok = sendReading(distance);

    if (!ok) {
      // Mode offline: tetap hitung status lokal berdasarkan ambang terakhir dari server.
      if (!offlineMode) Serial.println("[MODE] Offline — klasifikasi lokal aktif");
      if (distance > 0) {
        float level = sensorHeight - distance;
        if (level < 0) level = 0;
        if (level > sensorHeight) level = sensorHeight;
        currentStatus = localClassify(level);
        Serial.printf("[LOKAL] jarak=%.1f cm  level=%.1f cm  status=%s\n",
                      distance, level, statusName(currentStatus));
      } else {
        Serial.println("[LOKAL] Sensor timeout — periksa kabel ECHO/TRIG");
      }
    } else if (offlineMode) {
      Serial.println("[MODE] Online — status dari server");
    }
    offlineMode = !ok;
  }
}
