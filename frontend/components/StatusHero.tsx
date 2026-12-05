import { STATUS_META, STATUS_ORDER, type Reading, type Settings } from "@/lib/types";
import { fmtAgo, fmtNum } from "@/lib/format";

export default function StatusHero({
  latest, settings, online, now,
}: { latest: Reading | null; settings: Settings | null; online: boolean; now: number }) {
  const status = latest?.status ?? "NORMAL";
  const meta = STATUS_META[status];

  const reasons: string[] = [];
  if (latest) {
    reasons.push(`Ketinggian air ${fmtNum(latest.level_cm)} cm`);
    if (settings && (latest.rate_cm_min ?? 0) >= settings.rate_threshold_cm_min && (latest.confidence ?? 0) >= 0.6 && status !== "NORMAL")
      reasons.push(`naik cepat ${fmtNum(latest.rate_cm_min, 2)} cm/menit`);
    if (latest.anomaly) reasons.push(`pembacaan terakhir anomali: ${latest.anomaly_note}`);
  }

  return (
    <section className={`hero hero-${status.toLowerCase()}`} style={{ ["--c" as string]: meta.color }}>
      <div className="hero-main">
        <div className="hero-kicker">Status Risiko Banjir</div>
        <div className="hero-status">{latest ? meta.label : "MENUNGGU DATA"}</div>
        <p className="hero-advice">
          {latest ? meta.advice : "Belum ada data dari sensor. Nyalakan ESP32 atau jalankan simulator."}
        </p>
        {reasons.length > 0 && <p className="hero-reasons">{reasons.join(" · ")}</p>}
      </div>

      <div className="hero-side">
        <div className="ladder">
          {[...STATUS_ORDER].reverse().map((s) => (
            <div key={s} className={`ladder-step ${s === status && latest ? "active" : ""}`}
                 style={{ ["--c" as string]: STATUS_META[s].color }}>
              <span className="dot" />
              <span>{s}</span>
              <span className="ladder-th">
                {settings &&
                  (s === "AWAS" ? `≥ ${settings.awas_cm}` :
                   s === "SIAGA" ? `≥ ${settings.siaga_cm}` :
                   s === "WASPADA" ? `≥ ${settings.waspada_cm}` : `< ${settings.waspada_cm}`)} cm
              </span>
            </div>
          ))}
        </div>
        <div className={`conn ${online ? "on" : "off"}`}>
          <span className="dot" />
          {latest ? (online ? `Sensor online · ${fmtAgo(latest.ts, now)}` : `Sensor offline · terakhir ${fmtAgo(latest.ts, now)}`) : "Belum ada perangkat"}
        </div>
      </div>
    </section>
  );
}
