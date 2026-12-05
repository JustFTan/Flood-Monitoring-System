"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AlertsPanel from "@/components/AlertsPanel";
import LevelChart from "@/components/LevelChart";
import SettingsPanel from "@/components/SettingsPanel";
import StatusCard from "@/components/StatusCard";
import { apiBase } from "@/lib/api";
import { fmtEta, fmtNum } from "@/lib/format";
import { useFloodData } from "@/lib/useFloodData";
import { STATUS_META, type Alert } from "@/lib/types";

export default function Dashboard() {
  const [now, setNow] = useState(() => Date.now());
  const [notifOn, setNotifOn] = useState(false);
  const [toasts, setToasts] = useState<Alert[]>([]);
  const audioRef = useRef<AudioContext | null>(null);
  const notifRef = useRef(notifOn);
  notifRef.current = notifOn;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const beep = useCallback(() => {
    const ctx = audioRef.current;
    if (!ctx) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    o.connect(g).connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
    o.start();
    o.stop(ctx.currentTime + 0.45);
  }, []);

  const handleAlert = useCallback((a: Alert) => {
    setToasts((t) => [a, ...t].slice(0, 3));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== a.id)), 8000);
    if (!notifRef.current) return;
    beep();
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(`Flood Monitor – ${a.status ?? a.type}`, { body: a.message, tag: `alert-${a.id}` });
    }
  }, [beep]);

  const d = useFloodData(handleAlert);

  // satu tombol: aktifkan suara + notifikasi browser sekaligus
  const toggleNotif = async () => {
    if (notifOn) return setNotifOn(false);
    if (!audioRef.current) audioRef.current = new AudioContext();
    await audioRef.current.resume();
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      await Notification.requestPermission();
    }
    setNotifOn(true);
  };

  const latest = d.latest;
  const status = latest?.status ?? "NORMAL";
  const online = !!d.status?.online;

  useEffect(() => {
    document.title = latest ? `${status} · ${latest.level_cm.toFixed(1)} cm – Flood Monitor` : "Flood Monitor";
  }, [latest, status]);

  const rate = latest?.rate_cm_min ?? null;

  return (
    <main className="wrap" style={{ ["--status" as string]: STATUS_META[status].color }}>
      <header className="top">
        <div>
          <h1>Monitoring Banjir</h1>
          <p>Ketinggian air real-time · ESP32 + HC-SR04</p>
        </div>
        <div className="top-actions">
          {d.status && d.status.devices.length > 1 && (
            <select value={d.deviceId} onChange={(e) => d.setDeviceId(e.target.value)}>
              {d.status.devices.map((x) => <option key={x.device_id} value={x.device_id}>{x.device_id}</option>)}
            </select>
          )}
          <button className="btn" onClick={toggleNotif}>
            {notifOn ? "🔔 Notifikasi aktif" : "🔕 Aktifkan notifikasi"}
          </button>
          <span className={`conn ${d.connected ? "on" : ""}`}>
            <span className="dot" />{d.connected ? "Terhubung" : "Terputus"}
          </span>
        </div>
      </header>

      {d.error && (
        <div className="error">
          {d.error}.{" "}
          {apiBase() ? (
            <>Pastikan backend berjalan di <code>{apiBase()}</code>.</>
          ) : (
            <>Isi <code>NEXT_PUBLIC_API_URL</code> di project frontend Vercel, lalu Redeploy.</>
          )}
        </div>
      )}

      <StatusCard latest={latest} settings={d.settings} online={online} now={now} />

      <section className="stats">
        <div className="stat">
          <div className="stat-label">Laju kenaikan</div>
          <div className="stat-value">
            {rate !== null && rate > 0 ? "+" : ""}{fmtNum(rate, 2)}<small>cm/menit</small>
          </div>
          <div className="stat-sub">
            {rate === null ? "—" : rate > 0.1 ? "Air naik" : rate < -0.1 ? "Air turun" : "Stabil"}
          </div>
        </div>
        <div className="stat">
          <div className="stat-label">Prediksi 15 menit</div>
          <div className="stat-value">{fmtNum(latest?.pred_15_cm)}<small>cm</small></div>
          <div className="stat-sub">Menuju AWAS: {fmtEta(latest?.eta_awas_min)}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Perangkat</div>
          <div className="stat-value" style={{ color: online ? "var(--normal)" : "var(--awas)" }}>
            {online ? "Online" : "Offline"}
          </div>
          <div className="stat-sub">{d.deviceId || "—"}{latest?.rssi != null ? ` · sinyal ${latest.rssi} dBm` : ""}</div>
        </div>
      </section>

      <LevelChart readings={d.readings} settings={d.settings} rangeMin={d.rangeMin} setRangeMin={d.setRangeMin} />

      <AlertsPanel alerts={d.alerts} onAckAll={d.ackAll} />

      <SettingsPanel settings={d.settings} onSave={d.saveSettings} />

      <footer className="foot">Flood Early Warning System · IoT Cerdas</footer>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast"
               style={{ ["--c" as string]: t.status ? STATUS_META[t.status].color : "var(--muted)" }}>
            <b>{t.type === "STATUS" ? t.status : t.type === "ANOMALY" ? "ANOMALI" : "OFFLINE"}</b>
            {t.message}
          </div>
        ))}
      </div>
    </main>
  );
}
