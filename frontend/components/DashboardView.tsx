"use client";

import AiPanel from "./AiPanel";
import AlertList from "./AlertsPanel";
import LevelChart from "./LevelChart";
import StatusCard from "./StatusCard";
import { fmtNum } from "@/lib/format";
import type { useFloodData } from "@/lib/useFloodData";

type Data = ReturnType<typeof useFloodData>;

export default function DashboardView({ d, now, onOpenHistory }: { d: Data; now: number; onOpenHistory: () => void }) {
  const latest = d.latest;
  const online = !!d.status?.online;
  // pembacaan valid terakhir (anomali tidak dipakai untuk laju & prediksi)
  const valid = latest && !latest.anomaly ? latest : [...d.readings].reverse().find((r) => !r.anomaly) ?? null;
  const rate = valid?.rate_cm_min ?? null;
  const stats = d.status?.stats_24h;
  const totalStored = d.status?.devices.reduce((n, x) => n + x.total, 0) ?? 0;
  const unread = d.alerts.filter((a) => !a.acknowledged).length;

  const trend = rate === null ? "—" : rate > 0.1 ? "Air naik" : rate < -0.1 ? "Air turun" : "Stabil";

  return (
    <div className="view">
      <StatusCard latest={latest} settings={d.settings} online={online} now={now} />

      <section className="tiles">
        <div className="tile">
          <div className="tile-label">Laju kenaikan</div>
          <div className="tile-value">
            {rate !== null && rate > 0 ? "+" : ""}{fmtNum(rate, 2)}<small>cm/mnt</small>
          </div>
          <div className="tile-sub">{trend}</div>
        </div>
        <div className="tile">
          <div className="tile-label">Perangkat</div>
          <div className="tile-value" style={{ color: online ? "var(--normal)" : "var(--awas)" }}>
            {online ? "Online" : "Offline"}
          </div>
          <div className="tile-sub">{d.deviceId || "—"}{latest?.rssi != null ? ` · ${latest.rssi} dBm` : ""}</div>
        </div>
        <div className="tile">
          <div className="tile-label">Tertinggi 24 jam</div>
          <div className="tile-value">{fmtNum(stats?.max_level)}<small>cm</small></div>
          <div className="tile-sub">Rata-rata {fmtNum(stats?.avg_level)} cm</div>
        </div>
        <div className="tile">
          <div className="tile-label">Data tersimpan</div>
          <div className="tile-value">{totalStored.toLocaleString("id-ID")}</div>
          <div className="tile-sub">pembacaan di database</div>
        </div>
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Ketinggian air · live</h2>
              <p className="sub">15 menit terakhir dan prediksi 30 menit ke depan</p>
            </div>
          </div>
          <LevelChart readings={d.readings} settings={d.settings} rangeMin={15} showPred height={300} />
        </section>

        <AiPanel valid={valid} latest={latest} settings={d.settings} anomalies24h={stats?.anomalies ?? 0} />
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Notifikasi terbaru{unread > 0 && <span className="badge">{unread}</span>}</h2>
            <p className="sub">Otomatis saat status berubah, sensor anomali, atau perangkat offline</p>
          </div>
          <button className="btn" onClick={onOpenHistory}>Lihat semua</button>
        </div>
        <AlertList alerts={d.alerts} limit={4} />
      </section>
    </div>
  );
}
