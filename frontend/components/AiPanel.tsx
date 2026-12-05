import { STATUS_META, type Reading, type Settings, type Status } from "@/lib/types";
import { fmtEta, fmtNum } from "@/lib/format";

function classifyLevel(level: number | null, s: Settings): Status | null {
  if (level === null) return null;
  if (level >= s.awas_cm) return "AWAS";
  if (level >= s.siaga_cm) return "SIAGA";
  if (level >= s.waspada_cm) return "WASPADA";
  return "NORMAL";
}

/** Fitur AI: prediksi ketinggian, prediksi risiko, estimasi waktu menuju AWAS, deteksi anomali. */
export default function AiPanel({
  valid, latest, settings, anomalies24h,
}: {
  valid: Reading | null;        // pembacaan valid terakhir (sumber prediksi)
  latest: Reading | null;       // pembacaan terakhir (bisa anomali)
  settings: Settings | null;
  anomalies24h: number;
}) {
  const risk = settings ? classifyLevel(valid?.pred_30_cm ?? null, settings) : null;
  const conf = valid?.confidence;
  const lastIsAnomaly = !!latest?.anomaly;
  const noPred = valid?.pred_15_cm == null;
  const waiting = "menunggu data cukup (min. 5 titik)";

  return (
    <section className="card">
      <div className="card-head">
        <h2>Analisis AI</h2>
        <span className="hint">Regresi linear berbobot · keyakinan {conf == null ? "—" : `${Math.round(conf * 100)}%`}</span>
      </div>
      <div className="ai-grid">
        <div>
          <div className="stat-label">Prediksi ketinggian</div>
          <div className="ai-value">{fmtNum(valid?.pred_15_cm)} <small>cm</small></div>
          <div className="stat-sub">{noPred ? waiting : `15 menit · 30 menit: ${fmtNum(valid?.pred_30_cm)} cm`}</div>
        </div>
        <div>
          <div className="stat-label">Prediksi risiko (30 menit)</div>
          <div className="ai-value" style={{ color: risk ? STATUS_META[risk].color : undefined }}>{risk ?? "—"}</div>
          <div className="stat-sub">{noPred ? waiting : "berdasarkan prediksi ketinggian"}</div>
        </div>
        <div>
          <div className="stat-label">Estimasi menuju AWAS</div>
          <div className="ai-value">{fmtEta(valid?.eta_awas_min)}</div>
          <div className="stat-sub">{noPred ? waiting : valid?.eta_awas_min == null ? "air tidak sedang naik" : "jika laju tetap"}</div>
        </div>
        <div>
          <div className="stat-label">Deteksi anomali sensor</div>
          <div className="ai-value" style={{ color: lastIsAnomaly ? "var(--awas)" : "var(--normal)" }}>
            {lastIsAnomaly ? "Anomali" : "Normal"}
          </div>
          <div className="stat-sub">
            {lastIsAnomaly ? latest?.anomaly_note : `${anomalies24h} anomali dalam 24 jam`}
          </div>
        </div>
      </div>
    </section>
  );
}
