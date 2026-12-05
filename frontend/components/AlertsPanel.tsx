import { alertColor, type Alert } from "@/lib/types";
import { fmtAgo, fmtDateTime } from "@/lib/format";
import Icon from "./Icon";

const TYPE_LABEL = { STATUS: "Status", ANOMALY: "Anomali", OFFLINE: "Offline" } as const;
const TYPE_ICON = { STATUS: "bell", ANOMALY: "alert", OFFLINE: "wifiOff" } as const;

/** Daftar notifikasi. Dipakai ringkas di Dashboard (limit) dan lengkap di Riwayat. */
export default function AlertList({
  alerts, limit, onAck, now,
}: { alerts: Alert[]; limit?: number; onAck?: (id: number) => void; now?: number }) {
  const shown = limit ? alerts.slice(0, limit) : alerts;
  if (shown.length === 0) {
    return (
      <div className="empty small">
        <Icon name="check" size={16} />&nbsp;Belum ada notifikasi. Semua aman.
      </div>
    );
  }

  return (
    <ul className="alerts">
      {shown.map((a) => (
        <li key={a.id} className={a.acknowledged ? "read" : ""} style={{ ["--c" as string]: alertColor(a) }}>
          <span className="alert-icon"><Icon name={TYPE_ICON[a.type]} size={16} /></span>
          <div className="alert-body">
            <div className="msg">{a.message}</div>
            <div className="time" title={fmtDateTime(a.ts)}>
              {TYPE_LABEL[a.type]} · {now ? fmtAgo(a.ts, now) : fmtDateTime(a.ts)} · {a.device_id}
            </div>
          </div>
          {!a.acknowledged && !onAck && <span className="unread-dot" aria-label="Belum dibaca" />}
          {onAck && !a.acknowledged && (
            <button className="btn small" onClick={() => onAck(a.id)}>Dibaca</button>
          )}
        </li>
      ))}
    </ul>
  );
}
