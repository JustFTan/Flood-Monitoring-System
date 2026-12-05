"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { Alert, Reading, Settings, StatusResponse } from "./types";

const POLL_STATUS_MS = 1000;
const POLL_ALERTS_MS = 2500;

export function useFloodData(onAlert?: (a: Alert) => void) {
  const [deviceId, setDeviceId] = useState<string>("");
  const [rangeMin, setRangeMin] = useState<number>(15);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [latest, setLatest] = useState<Reading | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ref agar callback polling selalu membaca nilai terbaru tanpa membuat ulang interval
  const deviceRef = useRef(deviceId);
  const rangeRef = useRef(rangeMin);
  const onAlertRef = useRef(onAlert);
  const lastAlertIdRef = useRef<number | null>(null); // null = belum pernah memuat alert
  deviceRef.current = deviceId;
  rangeRef.current = rangeMin;
  onAlertRef.current = onAlert;

  // Backend di Vercel bersifat serverless (tanpa koneksi permanen), jadi data diambil
  // dengan polling: status & pembacaan terbaru tiap POLL_STATUS_MS, alert tiap POLL_ALERTS_MS.
  const statusBusyRef = useRef(false); // cegah request menumpuk saat jaringan lambat
  const refreshStatus = useCallback(async () => {
    if (statusBusyRef.current) return;
    statusBusyRef.current = true;
    try {
      const s = await api.status(deviceRef.current || undefined);
      setStatus(s);
      setSettings(s.settings);
      setConnected(true);
      setError(null);
      // pilih otomatis perangkat yang paling baru aktif
      if (!deviceRef.current && s.devices.length) {
        const newest = [...s.devices].sort((a, b) => b.last_seen - a.last_seen)[0];
        setDeviceId(newest.device_id);
        return;
      }
      const r = s.latest;
      if (!r || (deviceRef.current && r.device_id !== deviceRef.current)) return;
      setLatest((prev) => (prev && prev.ts >= r.ts ? prev : r));
      // tambahkan pembacaan baru ke grafik tanpa memuat ulang seluruh data
      const cutoff = Date.now() - rangeRef.current * 60000;
      setReadings((prev) => {
        if (prev.length && prev[prev.length - 1].ts >= r.ts) return prev;
        const next = [...prev, r];
        let i = 0;
        while (i < next.length && next[i].ts < cutoff) i++;
        return next.slice(i);
      });
    } catch (e) {
      setConnected(false);
      setError(`Tidak dapat terhubung ke backend (${(e as Error).message})`);
    } finally {
      statusBusyRef.current = false;
    }
  }, []);

  const loadReadings = useCallback(async () => {
    try {
      setReadings(await api.readings(rangeRef.current, deviceRef.current || undefined));
    } catch {}
  }, []);

  const loadAlerts = useCallback(async () => {
    try {
      const list = await api.alerts(50);
      const maxId = list.reduce((m, a) => Math.max(m, a.id), 0);
      const prevMax = lastAlertIdRef.current;
      if (prevMax !== null) {
        // alert yang muncul sejak polling sebelumnya -> tampilkan toast / notifikasi browser
        list
          .filter((a) => a.id > prevMax)
          .sort((a, b) => a.id - b.id)
          .forEach((a) => onAlertRef.current?.(a));
      }
      lastAlertIdRef.current = Math.max(prevMax ?? 0, maxId);
      setAlerts(list);
    } catch {}
  }, []);

  // muat awal + setiap kali perangkat / rentang waktu berubah
  useEffect(() => {
    refreshStatus();
    loadReadings();
  }, [deviceId, rangeMin, refreshStatus, loadReadings]);

  useEffect(() => {
    loadAlerts();
    const t1 = setInterval(() => {
      if (!document.hidden) refreshStatus();
    }, POLL_STATUS_MS);
    const t2 = setInterval(() => {
      if (!document.hidden) loadAlerts();
    }, POLL_ALERTS_MS);
    // muat ulang segera saat tab kembali aktif
    const onVisible = () => {
      if (!document.hidden) {
        refreshStatus();
        loadReadings();
        loadAlerts();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loadAlerts, refreshStatus, loadReadings]);

  const ack = async (id: number) => {
    await api.ack(id);
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, acknowledged: 1 } : a)));
  };
  const ackAll = async () => {
    await api.ackAll();
    setAlerts((prev) => prev.map((a) => ({ ...a, acknowledged: 1 })));
  };
  const saveSettings = async (s: Partial<Settings>) => {
    const res = await api.saveSettings(s);
    setSettings(res.settings);
    return res.settings;
  };

  return {
    deviceId, setDeviceId, rangeMin, setRangeMin,
    status, readings, alerts, latest, settings, connected, error,
    ack, ackAll, saveSettings,
  };
}
