import { api } from "@/lib/api";
import { fmtAgo, fmtNum } from "@/lib/format";
import type { Reading, StatusResponse } from "@/lib/types";

function signal(rssi: number | null | undefined) {
  if (rssi === null || rssi === undefined) return "—";
  const q = rssi >= -60 ? "Sangat baik" : rssi >= -70 ? "Baik" : rssi >= -80 ? "Cukup" : "Lemah";
  return `${rssi} dBm (${q})`;
}

export default function DevicePanel({
  status, latest, deviceId, now,
}: { status: StatusResponse | null; latest: Reading | null; deviceId: string; now: number }) {
  const st = status?.stats_24h;
  return (
    <div className="panel">
      <div className="panel-head"><h2>Perangkat &amp; Statistik 24 Jam</h2></div>
      <dl className="kv">
        <dt>Perangkat</dt><dd>{deviceId || "—"} <span className={`chip ${status?.online ? "on" : "off"}`}>{status?.online ? "online" : "offline"}</span></dd>
        <dt>Data terakhir</dt><dd>{latest ? fmtAgo(latest.ts, now) : "—"}</dd>
        <dt>Sinyal WiFi</dt><dd>{signal(latest?.rssi)}</dd>
        <dt>Notifikasi Telegram</dt><dd>{status?.telegram ? "Aktif" : "Tidak aktif"}</dd>
      </dl>
      <div className="minis">
        <div><small>Min</small><b>{fmtNum(st?.min_level)}</b><em>cm</em></div>
        <div><small>Rata-rata</small><b>{fmtNum(st?.avg_level)}</b><em>cm</em></div>
        <div><small>Maks</small><b>{fmtNum(st?.max_level)}</b><em>cm</em></div>
        <div><small>Laju maks</small><b>{fmtNum(st?.max_rate, 2)}</b><em>cm/mnt</em></div>
        <div><small>Data</small><b>{st?.n ?? "—"}</b><em>titik</em></div>
        <div><small>Anomali</small><b>{st?.anomalies ?? 0}</b><em>titik</em></div>
      </div>
      <div className="export">
        <span>Unduh data historis (CSV):</span>
        {[1, 24, 168].map((h) => (
          <a key={h} className="btn ghost" href={api.exportUrl(h, deviceId || undefined)}>
            {h === 1 ? "1 jam" : h === 24 ? "24 jam" : "7 hari"}
          </a>
        ))}
      </div>
    </div>
  );
}
