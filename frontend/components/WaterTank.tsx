import type { Settings } from "@/lib/types";

/** Visual tangki/kolom air: tinggi air + garis ambang Waspada/Siaga/Awas. */
export default function WaterTank({ level, settings }: { level: number | null; settings: Settings | null }) {
  const H = settings?.sensor_height_cm ?? 100;
  const TOP = 10, TH = 200, TX = 8, TW = 84;
  const p = level == null ? 0 : Math.max(0, Math.min(1, level / H));
  const y = TOP + TH * (1 - p);
  const yOf = (v: number) => TOP + TH * (1 - Math.max(0, Math.min(1, v / H)));

  const marks = settings
    ? [
        { v: settings.awas_cm, label: "Awas", c: "var(--awas)" },
        { v: settings.siaga_cm, label: "Siaga", c: "var(--siaga)" },
        { v: settings.waspada_cm, label: "Waspada", c: "var(--waspada)" },
      ]
    : [];

  return (
    <svg className="tank" viewBox="0 0 160 220" role="img"
         aria-label={level == null ? "Belum ada data" : `Ketinggian air ${level.toFixed(1)} cm dari ${H} cm`}>
      <defs>
        <clipPath id="tank-clip">
          <rect x={TX} y={TOP} width={TW} height={TH} rx={12} />
        </clipPath>
        <linearGradient id="tank-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--status)" stopOpacity={0.55} />
          <stop offset="100%" stopColor="var(--status)" stopOpacity={0.85} />
        </linearGradient>
      </defs>

      <rect x={TX} y={TOP} width={TW} height={TH} rx={12} fill="var(--soft)" />
      <g clipPath="url(#tank-clip)">
        <g className="tank-water" style={{ transform: `translate(${TX}px, ${y - 4}px)` }}>
          <path className="wave back" d="M0 4 q20 -6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V230 H0 Z"
                fill="var(--status)" opacity={0.25} />
          <path className="wave" d="M-40 4 q20 6 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V230 H-40 Z"
                fill="url(#tank-water)" />
        </g>
      </g>
      {marks.map((m) => (
        <g key={m.label}>
          <line x1={TX} x2={TX + TW + 6} y1={yOf(m.v)} y2={yOf(m.v)} stroke={m.c} strokeWidth={1.5} strokeDasharray="4 3" />
          <text x={TX + TW + 10} y={yOf(m.v) + 4} fontSize={11} fill={m.c} fontWeight={600}>{m.label}</text>
        </g>
      ))}
      <rect x={TX} y={TOP} width={TW} height={TH} rx={12} fill="none" stroke="var(--border)" strokeWidth={2} />
    </svg>
  );
}
