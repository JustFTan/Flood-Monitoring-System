import { STATUS_META, type Alert } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";

const TYPE_LABEL = { STATUS: "Status", ANOMALY: "Anomali", OFFLINE: "Offline" } as const;

export default function AlertsPanel({
  alerts, onAck, onAckAll,
}: { alerts: Alert[]; onAck: (id: number) => void; onAckAll: () => void }) {
  const unread = alerts.filter((a) => !a.acknowledged).length;
  return (
    <div className="panel alerts-panel">
      <div className="panel-head">
        <h2>Notifikasi {unread > 0 && <span className="badge">{unread}</span>}</h2>
        {unread > 0 && <button className="btn ghost" onClick={onAckAll}>Tandai semua dibaca</button>}
      </div>
      <ul className="alerts">
        {alerts.length === 0 && <li className="empty">Belum ada notifikasi.</li>}
        {alerts.map((a) => {
          const color = a.type === "STATUS" && a.status ? STATUS_META[a.status].color
            : a.type === "ANOMALY" ? "#c084fc" : "var(--muted)";
          return (
            <li key={a.id} className={a.acknowledged ? "read" : ""} style={{ ["--c" as string]: color }}>
              <div className="alert-top">
                <span className="pill">{a.type === "STATUS" && a.status ? a.status : TYPE_LABEL[a.type]}</span>
                <span className="alert-meta">{a.device_id} · {fmtDateTime(a.ts)}</span>
                {!a.acknowledged && <button className="btn tiny" onClick={() => onAck(a.id)}>OK</button>}
              </div>
              <div className="alert-msg">{a.message}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
