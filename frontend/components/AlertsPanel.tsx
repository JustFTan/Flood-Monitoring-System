import { STATUS_META, type Alert } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";

export default function AlertsPanel({ alerts, onAckAll }: { alerts: Alert[]; onAckAll: () => void }) {
  const unread = alerts.filter((a) => !a.acknowledged).length;
  const shown = alerts.slice(0, 8);

  return (
    <section className="card">
      <div className="card-head">
        <h2>Notifikasi terbaru{unread > 0 ? ` (${unread} baru)` : ""}</h2>
        {unread > 0 && <button className="link" onClick={onAckAll}>Tandai sudah dibaca</button>}
      </div>
      {shown.length === 0 ? (
        <div className="empty" style={{ padding: "12px 0" }}>Belum ada notifikasi.</div>
      ) : (
        <ul className="alerts">
          {shown.map((a) => {
            const color = a.status ? STATUS_META[a.status].color : "var(--muted)";
            return (
              <li key={a.id} className={a.acknowledged ? "read" : ""} style={{ ["--c" as string]: color }}>
                <span className="tag" />
                <div>
                  <div className="msg">{a.message}</div>
                  <div className="time">{fmtDateTime(a.ts)} · {a.device_id}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
