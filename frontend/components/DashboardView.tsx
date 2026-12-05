"use client";

import AiPanel from "./AiPanel";
import AlertList from "./AlertsPanel";
import Icon from "./Icon";
import LevelChart from "./LevelChart";
import StatusCard from "./StatusCard";
import StatusPill from "./StatusPill";
import { fmtAgo, fmtNum } from "@/lib/format";
import type { Status } from "@/lib/types";
import type { useFloodData } from "@/lib/useFloodData";

type Data = ReturnType<typeof useFloodData>;

const RANGES = [5, 15, 60] as const;

function signalBars(rssi: number | null | undefined) {
  if (rssi == null) return 0;
  return rssi > -55 ? 4 : rssi > -67 ? 3 : rssi > -75 ? 2 : 1;
}

function Skeleton() {
  return (
    <div className="view" aria-busy>
      <div className="skel" style={{ height: 260 }} />
      <div className="tiles">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 92 }} />)}</div>
      <div className="grid-2"><div className="skel" style={{ height: 360 }} /><div className="skel" style={{ height: 360 }} /></div>
    </div>
  );
}

export default function DashboardView({ d, now, onOpenHistory }: { d: Data; now: number; onOpenHistory: () => void }) {
  if (!d.status && !d.error) return <Skeleton />;

  const latest = d.latest;
  const online = !!d.status?.online;
  // pembacaan valid terakhir (anomali tidak dipakai untuk laju & prediksi)
  const valid = latest && !latest.anomaly ? latest : [...d.readings].reverse().find((r) => !r.anomaly) ?? null;
  const rate = valid?.rate_cm_min ?? null;
  const stats = d.status?.stats_24h;
  const unread = d.alerts.filter((a) => !a.acknowledged).length;
  const status: Status = latest?.status ?? "NORMAL";
  const s = d.settings;

  const pred30 = valid?.pred_30_cm ?? null;
  const pred30Status: Status | null = pred30 == null || !s ? null
    : pred30 >= s.awas_cm ? "AWAS" : pred30 >= s.siaga_cm ? "SIAGA" : pred30 >= s.waspada_cm ? "WASPADA" : "NORMAL";
  const rising = rate !== null && rate > 0.1;
  const falling = rate !== null && rate < -0.1;
  const bars = signalBars(latest?.rssi);

  return (
    <div className="view">
      {latest && (status === "AWAS" || status === "SIAGA") && (
        <div className={`banner ${status === "AWAS" ? "danger pulse" : "warn"}`} role="alert">
          <Icon name="alert" size={22} />
          <div>
            <b>{status === "AWAS" ? "BAHAYA BANJIR — SEGERA EVAKUASI" : "SIAGA BANJIR — SIAPKAN EVAKUASI"}</b>
            <span>Ketinggian air {latest.level_cm.toFixed(1)} cm. Ikuti arahan petugas setempat.</span>
          </div>
        </div>
      )}
      {d.status && !online && latest && (
        <div className="banner muted">
          <Icon name="wifiOff" size={20} />
          <div>
            <b>Perangkat {d.deviceId} offline</b>
            <span>Data terakhir {fmtAgo(latest.ts, now)}. Periksa daya dan WiFi ESP32.</span>
          </div>
        </div>
      )}

      <StatusCard latest={latest} valid={valid} settings={s} online={online} now={now} />

      <section className="tiles">
        <div className="tile">
          <div className="tile-head">
            <span className="tile-label">Laju perubahan</span>
            <span className={`tile-icon ${rising ? "danger" : falling ? "ok" : ""}`}>
              <Icon name={rising ? "up" : falling ? "down" : "flat"} size={16} />
            </span>
          </div>
          <div className="tile-value" style={{ color: rising ? "var(--siaga)" : undefined }}>
            {rate !== null && rate > 0 ? "+" : ""}{fmtNum(rate, 2)}<small>cm/mnt</small>
          </div>
          <div className="tile-sub">{rate === null ? "Menunggu data" : rising ? "Air naik" : falling ? "Air turun" : "Stabil"}</div>
        </div>

        <div className="tile">
          <div className="tile-head">
            <span className="tile-label">Prediksi 30 menit</span>
            <span className="tile-icon ai"><Icon name="sparkle" size={16} /></span>
          </div>
          <div className="tile-value">{fmtNum(pred30)}<small>cm</small></div>
          <div className="tile-sub"><StatusPill status={pred30Status} /></div>
        </div>

        <div className="tile">
          <div className="tile-head">
            <span className="tile-label">Perangkat</span>
            <span className="signal" aria-label={`Sinyal ${bars} dari 4`}>
              {[1, 2, 3, 4].map((i) => <i key={i} className={i <= bars && online ? "on" : ""} style={{ height: 4 + i * 3 }} />)}
            </span>
          </div>
          <div className="tile-value" style={{ color: online ? "var(--normal)" : "var(--awas)" }}>
            {online ? "Online" : "Offline"}
          </div>
          <div className="tile-sub">{d.deviceId || "—"}{latest?.rssi != null ? ` · ${latest.rssi} dBm` : ""}</div>
        </div>

        <div className="tile">
          <div className="tile-head">
            <span className="tile-label">Tertinggi 24 jam</span>
            <span className="tile-icon"><Icon name="peak" size={16} /></span>
          </div>
          <div className="tile-value">{fmtNum(stats?.max_level)}<small>cm</small></div>
          <div className="tile-sub">Rata-rata {fmtNum(stats?.avg_level)} cm · {stats?.n?.toLocaleString("id-ID") ?? 0} data</div>
        </div>
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Ketinggian air <span className="live-tag"><span className="dot" />LIVE</span></h2>
              <p className="sub">{d.rangeMin} menit terakhir dan prediksi AI ke depan</p>
            </div>
            <div className="seg" role="tablist" aria-label="Rentang grafik">
              {RANGES.map((m) => (
                <button key={m} className={d.rangeMin === m ? "on" : ""} onClick={() => d.setRangeMin(m)}>
                  {m < 60 ? `${m}m` : "1j"}
                </button>
              ))}
            </div>
          </div>
          <LevelChart readings={d.readings} settings={s} rangeMin={d.rangeMin} showPred height={300} />
        </section>

        <AiPanel valid={valid} latest={latest} settings={s} anomalies24h={stats?.anomalies ?? 0} />
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Notifikasi terbaru{unread > 0 && <span className="badge">{unread}</span>}</h2>
            <p className="sub">Otomatis saat status berubah, sensor anomali, atau perangkat offline</p>
          </div>
          <button className="btn" onClick={onOpenHistory}>Lihat semua</button>
        </div>
        <AlertList alerts={d.alerts} limit={4} now={now} />
      </section>
    </div>
  );
}
