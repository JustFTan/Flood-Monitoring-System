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
  valid: Reading | null;   // pembacaan valid terakhir (sumber prediksi)
  latest: Reading | null;  // pembacaan terakhir (bisa anomali)
  settings: Settings | null;
  anomalies24h: number;
}) {
  const risk = settings ? classifyLevel(valid?.pred_30_cm ?? null, settings) : null;
  const conf = valid?.confidence;
  const lastIsAnomaly = !!latest?.anomaly;
  const noPred = valid?.pred_15_cm == null;

  const rows: { label: string; value: React.ReactNode; color?: string }[] = [
    { label: "Prediksi 15 menit", value: noPred ? "—" : `${fmtNum(valid?.pred_15_cm)} cm` },
    { label: "Prediksi 30 menit", value: noPred ? "—" : `${fmtNum(valid?.pred_30_cm)} cm` },
    { label: "Prediksi risiko (30 mnt)", value: risk ?? "—", color: risk ? STATUS_META[risk].color : undefined },
    { label: "Estimasi menuju AWAS", value: noPred ? "—" : valid?.eta_awas_min == null ? "Tidak naik" : fmtEta(valid.eta_awas_min) },
    { label: "Keyakinan model (R²)", value: conf == null ? "—" : `${Math.round(conf * 100)}%` },
    {
      label: "Deteksi anomali sensor",
      value: lastIsAnomaly ? "Anomali" : "Normal",
      color: lastIsAnomaly ? "var(--awas)" : "var(--normal)",
    },
  ];

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Analisis AI</h2>
          <p className="sub">Regresi linear berbobot, data {settings?.rate_window_min ?? 5} menit terakhir</p>
        </div>
      </div>
      <dl className="kv">
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd style={{ color: r.color }}>{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="note">
        {lastIsAnomaly
          ? `Pembacaan terakhir diabaikan: ${latest?.anomaly_note}`
          : noPred
            ? "Menunggu data cukup (minimal 5 pembacaan) untuk prediksi."
            : `${anomalies24h} pembacaan anomali terdeteksi dalam 24 jam.`}
      </p>
    </section>
  );
}
