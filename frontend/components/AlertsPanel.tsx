import { alertColor, type Alert } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";

const TYPE_LABEL = { STATUS: "Status", ANOMALY: "Anomali", OFFLINE: "Offline" } as const;

/** Daftar notifikasi. Dipakai ringkas di Dashboard (limit) dan lengkap di Riwayat. */
export default function AlertList({
  alerts, limit, onAck,
}: { alerts: Alert[]; limit?: number; onAck?: (id: number) => void }) {
  const shown = limit ? alerts.slice(0, limit) : alerts;
  if (shown.length === 0) return <div className="empty small">Belum ada notifikasi.</div>;

  return (
    <ul className="alerts">
      {shown.map((a) => (
        <li key={a.id} className={a.acknowledged ? "read" : ""} style={{ ["--c" as string]: alertColor(a) }}>
          <span className="tag" />
          <div className="alert-body">
            <div className="msg">{a.message}</div>
            <div className="time">
              {TYPE_LABEL[a.type]} · {fmtDateTime(a.ts)} · {a.device_id}
            </div>
          </div>
          {onAck && !a.acknowledged && (
            <button className="btn small" onClick={() => onAck(a.id)}>Dibaca</button>
          )}
        </li>
      ))}
    </ul>
  );
}
