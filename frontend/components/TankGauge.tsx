import { STATUS_META, type Reading, type Settings } from "@/lib/types";
import { fmtNum } from "@/lib/format";

/** Visualisasi penampang sungai/wadah dengan garis batas status. */
export default function TankGauge({ latest, settings }: { latest: Reading | null; settings: Settings | null }) {
  const H = settings?.sensor_height_cm ?? 100;
  const level = latest?.level_cm ?? 0;
  const pct = Math.max(0, Math.min(100, (level / H) * 100));
  const color = STATUS_META[latest?.status ?? "NORMAL"].color;
  const marks = settings
    ? [
        { k: "AWAS", v: settings.awas_cm },
        { k: "SIAGA", v: settings.siaga_cm },
        { k: "WASPADA", v: settings.waspada_cm },
      ]
    : [];

  return (
    <div className="panel tank-panel">
      <div className="panel-head">
        <h2>Penampang Air</h2>
      </div>
      <div className="tank-wrap">
        <div className="sensor-head" title="Sensor HC-SR04">
          <span className="eye" /><span className="eye" />
        </div>
        <div className="tank">
          <div className="water" style={{ height: `${pct}%`, ["--c" as string]: color }}>
            <div className="wave" />
          </div>
          {marks.map((m) => (
            <div key={m.k} className="mark" style={{ bottom: `${(m.v / H) * 100}%`, ["--c" as string]: STATUS_META[m.k as "AWAS"].color }}>
              <span>{m.k} {m.v}</span>
            </div>
          ))}
          <div className="tank-level" style={{ bottom: `calc(${pct}% + 4px)` }}>{fmtNum(level)} cm</div>
        </div>
        <div className="tank-scale">
          <span>{H} cm</span>
          <span>0</span>
        </div>
      </div>
    </div>
  );
}
