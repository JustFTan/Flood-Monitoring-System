import { STATUS_META, type Reading, type Settings, type Status } from "@/lib/types";
import { fmtEta, fmtNum } from "@/lib/format";
import Icon from "./Icon";

function classifyLevel(level: number | null | undefined, s: Settings | null): Status | null {
  if (level == null || !s) return null;
  if (level >= s.awas_cm) return "AWAS";
  if (level >= s.siaga_cm) return "SIAGA";
  if (level >= s.waspada_cm) return "WASPADA";
  return "NORMAL";
}

/** Fitur AI: prediksi ketinggian & risiko (garis waktu), estimasi menuju AWAS, keyakinan model, anomali. */
export default function AiPanel({
  valid, latest, settings, anomalies24h,
}: {
  valid: Reading | null;   // pembacaan valid terakhir (sumber prediksi)
  latest: Reading | null;  // pembacaan terakhir (bisa anomali)
  settings: Settings | null;
  anomalies24h: number;
}) {
  const conf = valid?.confidence ?? null;
  const lastIsAnomaly = !!latest?.anomaly;
  const noPred = valid?.pred_15_cm == null;
  const eta = valid?.eta_awas_min ?? null;

  const steps = [
    { label: "Sekarang", v: valid?.level_cm ?? null },
    { label: "+15 menit", v: noPred ? null : valid?.pred_15_cm ?? null },
    { label: "+30 menit", v: noPred ? null : valid?.pred_30_cm ?? null },
  ].map((x, i) => ({
    ...x,
    // "Sekarang" memakai status resmi dari server (sudah termasuk eskalasi karena tren)
    st: i === 0 && valid ? valid.status : classifyLevel(x.v, settings),
  }));

  const confPct = conf == null ? null : Math.round(conf * 100);
  const confLabel = confPct == null ? "—" : confPct >= 80 ? "Tinggi" : confPct >= 40 ? "Sedang" : "Rendah";

  let etaBox: { cls: string; title: string; sub: string };
  if (noPred) etaBox = { cls: "", title: "Mengumpulkan data…", sub: "Minimal 3 pembacaan dalam 10 detik" };
  else if (eta === 0) etaBox = { cls: "danger", title: "Sudah di level AWAS", sub: "Segera evakuasi" };
  else if (eta != null) etaBox = { cls: eta <= 30 ? "danger" : "warn", title: `±${fmtEta(eta)}`, sub: "perkiraan hingga mencapai AWAS" };
  else etaBox = { cls: "ok", title: "Tidak menuju AWAS", sub: "Tidak ada tren kenaikan" };

  return (
    <section className="card ai">
      <div className="card-head">
        <div>
          <h2><Icon name="sparkle" size={16} className="ai-icon" /> Prediksi AI</h2>
          <p className="sub">Ensembel regresi · jendela {settings?.rate_window_min ?? 5} menit</p>
        </div>
      </div>

      <ol className="timeline">
        {steps.map((s) => (
          <li key={s.label} style={{ ["--c" as string]: s.st ? STATUS_META[s.st].color : "var(--border)" }}>
            <span className="tl-dot" />
            <span className="tl-label">{s.label}</span>
            <span className="tl-value">{s.v == null ? "—" : `${fmtNum(s.v)} cm`}</span>
            <span className="tl-status">{s.st ?? ""}</span>
          </li>
        ))}
      </ol>

      <div className={`eta-box ${etaBox.cls}`}>
        <Icon name="clock" size={20} />
        <div>
          <div className="eta-title">{etaBox.title}</div>
          <div className="eta-sub">{etaBox.sub}</div>
        </div>
      </div>

      <div className="meter-row">
        <div className="meter-head">
          <span>Keyakinan model</span>
          <b>{confPct == null ? "—" : `${confPct}% · ${confLabel}`}</b>
        </div>
        <div className="meter"><div style={{ width: `${confPct ?? 0}%` }} /></div>
      </div>

      <dl className="kv">
        <div>
          <dt>Sensor</dt>
          <dd style={{ color: lastIsAnomaly ? "var(--awas)" : "var(--normal)" }}>
            {lastIsAnomaly ? "Anomali terdeteksi" : "Normal"}
          </dd>
        </div>
        <div>
          <dt>Anomali 24 jam</dt>
          <dd>{anomalies24h}</dd>
        </div>
      </dl>
      {lastIsAnomaly && <p className="note">Diabaikan: {latest?.anomaly_note}</p>}
    </section>
  );
}
