import type { Reading, Settings } from "@/lib/types";
import { fmtEta, fmtNum } from "@/lib/format";

export default function StatCards({ latest, settings }: { latest: Reading | null; settings: Settings | null }) {
  const level = latest?.level_cm ?? null;
  const pct = level !== null && settings ? (level / settings.sensor_height_cm) * 100 : null;
  const rate = latest?.rate_cm_min ?? null;
  const fast = rate !== null && settings && rate >= settings.rate_threshold_cm_min && (latest?.confidence ?? 0) >= 0.6;
  const arrow = rate === null ? "" : rate > 0.1 ? "▲" : rate < -0.1 ? "▼" : "▶";
  const conf = latest?.confidence;

  return (
    <section className="cards">
      <div className="card">
        <div className="card-label">Ketinggian Air</div>
        <div className="card-value">{fmtNum(level)}<span className="unit">cm</span></div>
        <div className="card-sub">
          {pct !== null ? `${pct.toFixed(0)}% dari kedalaman ${settings!.sensor_height_cm} cm` : "—"}
          {latest && <> · jarak sensor {fmtNum(latest.distance_cm)} cm</>}
        </div>
      </div>

      <div className={`card ${fast ? "card-warn" : ""}`}>
        <div className="card-label">Laju Kenaikan</div>
        <div className="card-value">
          <span className={`arrow ${rate !== null && rate > 0.1 ? "up" : rate !== null && rate < -0.1 ? "down" : ""}`}>{arrow}</span>
          {rate !== null ? `${rate > 0 ? "+" : ""}${rate.toFixed(2)}` : "—"}
          <span className="unit">cm/mnt</span>
        </div>
        <div className="card-sub">
          {fast ? "Kenaikan cepat! Status dinaikkan 1 tingkat" : `Batas cepat ${settings?.rate_threshold_cm_min ?? "—"} cm/mnt`}
        </div>
      </div>

      <div className="card">
        <div className="card-label">Prediksi Ketinggian <span className="tag">AI</span></div>
        <div className="card-value split">
          <div><small>+15 mnt</small>{fmtNum(latest?.pred_15_cm)}<span className="unit">cm</span></div>
          <div><small>+30 mnt</small>{fmtNum(latest?.pred_30_cm)}<span className="unit">cm</span></div>
        </div>
        <div className="card-sub">
          Regresi linear berbobot · keyakinan {conf !== null && conf !== undefined ? `${(conf * 100).toFixed(0)}%` : "—"}
        </div>
      </div>

      <div className={`card ${latest?.eta_awas_min !== null && latest?.eta_awas_min !== undefined && latest.eta_awas_min < 30 ? "card-danger" : ""}`}>
        <div className="card-label">Estimasi Menuju AWAS <span className="tag">AI</span></div>
        <div className="card-value">{fmtEta(latest?.eta_awas_min)}</div>
        <div className="card-sub">
          {latest?.eta_awas_min === null || latest?.eta_awas_min === undefined
            ? "Air tidak sedang naik"
            : `Batas AWAS ${settings?.awas_cm ?? "—"} cm`}
        </div>
      </div>
    </section>
  );
}
