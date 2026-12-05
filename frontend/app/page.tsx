"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AlertsPanel from "@/components/AlertsPanel";
import DevicePanel from "@/components/DevicePanel";
import LevelChart from "@/components/LevelChart";
import SettingsPanel from "@/components/SettingsPanel";
import StatCards from "@/components/StatCards";
import StatusHero from "@/components/StatusHero";
import TankGauge from "@/components/TankGauge";
import { apiBase } from "@/lib/api";
import { useFloodData } from "@/lib/useFloodData";
import { STATUS_META, type Alert } from "@/lib/types";

export default function Dashboard() {
  const [now, setNow] = useState(() => Date.now());
  const [showPred, setShowPred] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">("default");
  const [toasts, setToasts] = useState<Alert[]>([]);
  const audioRef = useRef<AudioContext | null>(null);
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    setNotifPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
    return () => clearInterval(t);
  }, []);

  const beep = useCallback((urgent: boolean) => {
    const ctx = audioRef.current;
    if (!ctx) return;
    const times = urgent ? 3 : 1;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = urgent ? 880 : 660;
      o.connect(g).connect(ctx.destination);
      const t0 = ctx.currentTime + i * 0.35;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.3, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.start(t0);
      o.stop(t0 + 0.3);
    }
  }, []);

  const handleAlert = useCallback((a: Alert) => {
    setToasts((t) => [a, ...t].slice(0, 4));
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== a.id)), 8000);

    const urgent = a.type === "STATUS" && (a.status === "SIAGA" || a.status === "AWAS");
    if (soundRef.current) beep(urgent);
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(`Flood Monitor – ${a.status ?? a.type}`, { body: a.message, tag: `alert-${a.id}` });
    }
  }, [beep]);

  const d = useFloodData(handleAlert);

  const enableNotif = async () => {
    if (typeof Notification === "undefined") return;
    setNotifPerm(await Notification.requestPermission());
  };
  const toggleSound = () => {
    if (!audioRef.current) audioRef.current = new AudioContext();
    audioRef.current.resume();
    setSoundOn((s) => !s);
  };

  const status = d.latest?.status ?? "NORMAL";
  useEffect(() => {
    document.title = d.latest ? `${status} · ${d.latest.level_cm.toFixed(1)} cm – Flood Monitor` : "Flood Monitor";
  }, [d.latest, status]);

  return (
    <main className="wrap" style={{ ["--status" as string]: STATUS_META[status].color }}>
      <header className="top">
        <div className="brand">
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden>
            <path d="M12 2.5c3.5 4.6 6.5 8.2 6.5 11.6A6.5 6.5 0 0 1 5.5 14.1C5.5 10.7 8.5 7.1 12 2.5z" fill="#38bdf8" />
            <path d="M3 20c2 0 2-1.2 4.5-1.2S9.5 20 12 20s2.5-1.2 4.5-1.2S19 20 21 20" stroke="#e6edf7" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          </svg>
          <div>
            <h1>Flood Early Warning System</h1>
            <p>Monitoring ketinggian air · ESP32 + HC-SR04</p>
          </div>
        </div>

        <div className="top-actions">
          {d.status && d.status.devices.length > 1 && (
            <select value={d.deviceId} onChange={(e) => d.setDeviceId(e.target.value)}>
              {d.status.devices.map((x) => <option key={x.device_id} value={x.device_id}>{x.device_id}</option>)}
            </select>
          )}
          <button className={`btn ghost ${soundOn ? "active" : ""}`} onClick={toggleSound}>
            {soundOn ? "🔔 Suara aktif" : "🔕 Suara mati"}
          </button>
          {notifPerm !== "granted" && notifPerm !== "unsupported" && (
            <button className="btn ghost" onClick={enableNotif}>Aktifkan notifikasi browser</button>
          )}
          <span className={`live ${d.connected ? "on" : "off"}`}><span className="dot" />{d.connected ? "Real-time" : "Terputus"}</span>
          <span className="clock">{new Date(now).toLocaleTimeString("id-ID")}</span>
        </div>
      </header>

      {d.error && (
        <div className="banner-err">
          {d.error}.{" "}
          {apiBase() ? (
            <>Pastikan backend berjalan di <code>{apiBase()}</code>.</>
          ) : (
            <>
              Isi environment variable <code>NEXT_PUBLIC_API_URL</code> (URL backend) di project frontend
              Vercel, lalu <b>Redeploy</b>.
            </>
          )}
        </div>
      )}

      <StatusHero latest={d.latest} settings={d.settings} online={!!d.status?.online} now={now} />
      <StatCards latest={d.latest} settings={d.settings} />

      <section className="grid-main">
        <LevelChart readings={d.readings} settings={d.settings} rangeMin={d.rangeMin}
                    setRangeMin={d.setRangeMin} showPred={showPred} setShowPred={setShowPred} />
        <TankGauge latest={d.latest} settings={d.settings} />
      </section>

      <section className="grid-bottom">
        <AlertsPanel alerts={d.alerts} onAck={d.ack} onAckAll={d.ackAll} />
        <DevicePanel status={d.status} latest={d.latest} deviceId={d.deviceId} now={now} />
        <SettingsPanel settings={d.settings} onSave={d.saveSettings} />
      </section>

      <footer className="foot">
        Data disimpan di SQLite · Prediksi: regresi linear berbobot · Deteksi anomali: jangkauan sensor &amp; lonjakan terhadap median
      </footer>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast"
               style={{ ["--c" as string]: t.status ? STATUS_META[t.status].color : "#c084fc" }}>
            <b>{t.type === "STATUS" ? t.status : t.type === "ANOMALY" ? "ANOMALI" : "OFFLINE"}</b>
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </main>
  );
}
