import { alertColor, type Alert } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";

export default function AlertsPanel({
  alerts, onAckAll, telegram, browserOn,
}: { alerts: Alert[]; onAckAll: () => void; telegram: boolean; browserOn: boolean }) {
  const unread = alerts.filter((a) => !a.acknowledged).length;
  const shown = alerts.slice(0, 8);

  return (
    <section className="card">
      <div className="card-head">
        <h2>Notifikasi otomatis{unread > 0 ? ` (${unread} baru)` : ""}</h2>
        {unread > 0 && <button className="link" onClick={onAckAll}>Tandai sudah dibaca</button>}
      </div>
      <p className="hint" style={{ margin: "-4px 0 12px" }}>
        Dikirim saat status berubah, sensor anomali, atau perangkat offline · Kanal: dashboard
        {browserOn ? " · browser + suara" : ""}{telegram ? " · Telegram" : ""}
      </p>
      {shown.length === 0 ? (
        <div className="empty" style={{ padding: "12px 0" }}>Belum ada notifikasi.</div>
      ) : (
        <ul className="alerts">
          {shown.map((a) => {
            return (
              <li key={a.id} className={a.acknowledged ? "read" : ""} style={{ ["--c" as string]: alertColor(a) }}>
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
