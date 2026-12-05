import { STATUS_META, type Reading, type Settings } from "@/lib/types";
import { fmtAgo, fmtEta } from "@/lib/format";
import Icon, { type IconName } from "./Icon";
import WaterTank from "./WaterTank";

type Insight = { icon: IconName; text: string; tone?: "warn" | "danger" | "ok" };

/** Ringkasan otomatis yang langsung bisa dibaca: arah air, jarak ke ambang berikutnya, ETA AWAS. */
function insights(latest: Reading | null, valid: Reading | null, s: Settings | null): Insight[] {
  if (!latest || !s) return [];
  const out: Insight[] = [];
  const level = latest.level_cm;
  const rate = valid?.rate_cm_min ?? null;

  if (rate !== null && valid?.confidence != null) {
    if (rate > 0.1) out.push({ icon: "up", text: `Naik ${rate.toFixed(2)} cm/menit`, tone: rate >= s.rate_threshold_cm_min ? "danger" : "warn" });
    else if (rate < -0.1) out.push({ icon: "down", text: `Turun ${Math.abs(rate).toFixed(2)} cm/menit`, tone: "ok" });
    else out.push({ icon: "flat", text: "Permukaan air stabil", tone: "ok" });
  }

  const next = [
    { v: s.waspada_cm, n: "WASPADA" }, { v: s.siaga_cm, n: "SIAGA" }, { v: s.awas_cm, n: "AWAS" },
  ].find((t) => t.v > level);
  out.push(next
    ? { icon: "info", text: `${(next.v - level).toFixed(1)} cm di bawah batas ${next.n} (${next.v} cm)` }
    : { icon: "alert", text: `${(level - s.awas_cm).toFixed(1)} cm di atas batas AWAS`, tone: "danger" });

  const eta = valid?.eta_awas_min;
  if (eta != null && eta > 0) out.push({ icon: "clock", text: `AWAS diperkirakan ${fmtEta(eta)} lagi`, tone: eta <= 30 ? "danger" : "warn" });
  if (latest.anomaly) out.push({ icon: "alert", text: `Pembacaan terakhir anomali, diabaikan`, tone: "warn" });
  return out;
}

/** Kartu utama: status risiko, saran tindakan, ketinggian air + tangki visual. */
export default function StatusCard({
  latest, valid, settings, online, now,
}: { latest: Reading | null; valid: Reading | null; settings: Settings | null; online: boolean; now: number }) {
  const status = latest?.status ?? "NORMAL";
  const H = settings?.sensor_height_cm ?? 100;
  const pct = latest ? Math.round((latest.level_cm / H) * 100) : null;

  return (
    <section className="card hero">
      <div className="hero-main">
        <div className="eyebrow">Status risiko banjir</div>
        <div className="hero-status">
          <span className="hero-dot" />
          {latest ? STATUS_META[status].label : "Menunggu data"}
        </div>
        <p className="hero-advice">{latest ? STATUS_META[status].advice : "Belum ada pembacaan dari sensor."}</p>

        <ul className="insights">
          {insights(latest, valid, settings).map((i) => (
            <li key={i.text} className={i.tone ?? ""}><Icon name={i.icon} size={15} />{i.text}</li>
          ))}
        </ul>

        <div className="hero-level-row">
          <div>
            <div className="eyebrow">Ketinggian air</div>
            {/* key = ts -> angka "berkedip" halus setiap ada data baru */}
            <div className="hero-level" key={latest?.ts}>
              {latest ? latest.level_cm.toFixed(1) : "—"}<small>cm</small>
            </div>
          </div>
          <div className="hero-side">
            <div><span className="muted">Terisi</span> <b>{pct ?? "—"}%</b> <span className="muted">dari {H} cm</span></div>
            <div className={`fresh ${online ? "on" : ""}`}>
              <span className="dot" />
              {latest ? `Diperbarui ${fmtAgo(latest.ts, now)}` : "—"}{latest && !online ? " · perangkat offline" : ""}
            </div>
          </div>
        </div>
      </div>

      <div className="hero-tank">
        <WaterTank level={latest?.level_cm ?? null} settings={settings} />
      </div>
    </section>
  );
}
