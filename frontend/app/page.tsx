"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DashboardView from "@/components/DashboardView";
import HistoryView from "@/components/HistoryView";
import SettingsView from "@/components/SettingsPanel";
import { apiBase } from "@/lib/api";
import { useFloodData } from "@/lib/useFloodData";
import { STATUS_META, alertColor, type Alert } from "@/lib/types";

const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "riwayat", label: "Riwayat Data" },
  { id: "pengaturan", label: "Pengaturan" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function Page() {
  const [tab, setTabState] = useState<Tab>("dashboard");
  const [now, setNow] = useState(() => Date.now());
  const [notifOn, setNotifOn] = useState(false);
  const [toasts, setToasts] = useState<Alert[]>([]);
  const audioRef = useRef<AudioContext | null>(null);
  const notifRef = useRef(notifOn);
  notifRef.current = notifOn;

  // tab disimpan di URL (#riwayat) supaya bisa di-refresh / dibagikan
  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1) as Tab;
      if (TABS.some((t) => t.id === h)) setTabState(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { window.removeEventListener("hashchange", fromHash); clearInterval(t); };
  }, []);

  const setTab = (t: Tab) => {
    setTabState(t);
    history.replaceState(null, "", t === "dashboard" ? window.location.pathname : `#${t}`);
    window.scrollTo({ top: 0 });
  };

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

  const status = d.latest?.status ?? "NORMAL";
  const unread = d.alerts.filter((a) => !a.acknowledged).length;

  useEffect(() => {
    document.title = d.latest ? `${status} · ${d.latest.level_cm.toFixed(1)} cm – Flood Monitor` : "Flood Monitor";
  }, [d.latest, status]);

  return (
    <div style={{ ["--status" as string]: STATUS_META[status].color }}>
      <header className="appbar">
        <div className="appbar-inner">
          <div className="brand">
            <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden>
              <rect width="24" height="24" rx="7" fill="#2563eb" />
              <path d="M12 5c2.4 3.1 4.4 5.5 4.4 7.8a4.4 4.4 0 0 1-8.8 0C7.6 10.5 9.6 8.1 12 5z" fill="#fff" />
            </svg>
            <div>
              <div className="brand-title">Flood Monitor</div>
              <div className="brand-sub">Sistem Peringatan Dini Banjir</div>
            </div>
          </div>

          <div className="appbar-actions">
            {d.status && d.status.devices.length > 1 && (
              <select value={d.deviceId} onChange={(e) => d.setDeviceId(e.target.value)} aria-label="Perangkat">
                {d.status.devices.map((x) => <option key={x.device_id} value={x.device_id}>{x.device_id}</option>)}
              </select>
            )}
            <button className={`btn ${notifOn ? "active" : ""}`} onClick={toggleNotif}
                    title="Suara + notifikasi browser">
              {notifOn ? "🔔" : "🔕"}<span className="btn-text">{notifOn ? "Notifikasi aktif" : "Notifikasi mati"}</span>
            </button>
            <span className={`conn ${d.connected ? "on" : ""}`}>
              <span className="dot" />{d.connected ? "Live" : "Terputus"}
            </span>
          </div>
        </div>

        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
              {t.label}
              {t.id === "riwayat" && unread > 0 && <span className="badge">{unread}</span>}
            </button>
          ))}
        </nav>
      </header>

      <main className="wrap">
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

        {tab === "dashboard" && <DashboardView d={d} now={now} onOpenHistory={() => setTab("riwayat")} />}
        {tab === "riwayat" && <HistoryView d={d} />}
        {tab === "pengaturan" && <SettingsView d={d} now={now} />}

        <footer className="foot">Flood Early Warning System · ESP32 + HC-SR04 · IoT Cerdas</footer>
      </main>

      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast" style={{ ["--c" as string]: alertColor(t) }}>
            <b>{t.type === "STATUS" ? t.status : t.type === "ANOMALY" ? "ANOMALI" : "OFFLINE"}</b>
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
