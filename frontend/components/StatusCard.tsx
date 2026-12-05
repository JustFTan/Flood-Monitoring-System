import { STATUS_META, type Reading, type Settings } from "@/lib/types";
import { fmtAgo } from "@/lib/format";

/** Kartu utama: klasifikasi status risiko + ketinggian air saat ini. */
export default function StatusCard({
  latest, settings, online, now,
}: { latest: Reading | null; settings: Settings | null; online: boolean; now: number }) {
  const status = latest?.status ?? "NORMAL";
  const H = settings?.sensor_height_cm ?? 100;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / H) * 100))}%`;

  return (
    <section className="card hero">
      <div className="hero-row">
        <div>
          <div className="eyebrow">Status risiko banjir</div>
          <div className="hero-status">{latest ? STATUS_META[status].label : "—"}</div>
          <p className="hero-advice">{latest ? STATUS_META[status].advice : "Menunggu data dari sensor…"}</p>
        </div>
        <div className="hero-right">
          <div className="eyebrow">Ketinggian air</div>
          <div className="hero-level">{latest ? latest.level_cm.toFixed(1) : "—"}<small>cm</small></div>
          <div className="hero-meta">
            {latest ? `Diperbarui ${fmtAgo(latest.ts, now)}` : "—"}{latest && !online ? " · offline" : ""}
          </div>
        </div>
      </div>

      {settings && (
        <div className="scale">
          <div className="bar">
            <div className="bar-fill" style={{ width: pct(latest?.level_cm ?? 0) }} />
            {[settings.waspada_cm, settings.siaga_cm, settings.awas_cm].map((v) => (
              <div key={v} className="bar-mark" style={{ left: pct(v) }} />
            ))}
          </div>
          <div className="bar-labels">
            <span style={{ left: 0, transform: "none" }}>0</span>
            <span style={{ left: pct(settings.waspada_cm) }}>Waspada {settings.waspada_cm}</span>
            <span style={{ left: pct(settings.siaga_cm) }}>Siaga {settings.siaga_cm}</span>
            <span style={{ left: pct(settings.awas_cm) }}>Awas {settings.awas_cm}</span>
            <span style={{ right: 0, left: "auto", transform: "none" }}>{H} cm</span>
          </div>
        </div>
      )}
    </section>
  );
}
