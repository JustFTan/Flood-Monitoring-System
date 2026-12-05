"use client";

import { useMemo } from "react";
import {
  Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Reading, Settings } from "@/lib/types";
import { fmtNum, fmtTime } from "@/lib/format";

const RANGES = [
  { m: 15, label: "15 mnt" },
  { m: 60, label: "1 jam" },
  { m: 1440, label: "24 jam" },
];

export default function LevelChart({
  readings, settings, rangeMin, setRangeMin,
}: {
  readings: Reading[]; settings: Settings | null; rangeMin: number; setRangeMin: (m: number) => void;
}) {
  const H = settings?.sensor_height_cm ?? 100;
  // pembacaan anomali (error sensor) tidak ditampilkan agar grafik bersih
  const data = useMemo(
    () => readings.filter((r) => !r.anomaly).map((r) => ({ ts: r.ts, level: r.level_cm })),
    [readings],
  );

  const lines = settings
    ? [
        { y: settings.waspada_cm, c: "var(--waspada)", label: "Waspada" },
        { y: settings.siaga_cm, c: "var(--siaga)", label: "Siaga" },
        { y: settings.awas_cm, c: "var(--awas)", label: "Awas" },
      ]
    : [];

  return (
    <section className="card">
      <div className="card-head">
        <h2>Grafik ketinggian air</h2>
        <div className="seg">
          {RANGES.map((r) => (
            <button key={r.m} className={rangeMin === r.m ? "on" : ""} onClick={() => setRangeMin(r.m)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="chart-box">
        {data.length === 0 ? (
          <div className="empty">Belum ada data pada rentang waktu ini.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis
                dataKey="ts" type="number" scale="time" domain={["dataMin", "dataMax"]}
                tickFormatter={(t) => (rangeMin <= 15 ? fmtTime(t) : fmtTime(t).slice(0, 5))}
                stroke="var(--muted)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={50}
              />
              <YAxis domain={[0, H]} stroke="var(--muted)" tick={{ fontSize: 11 }}
                     tickLine={false} axisLine={false} unit=" cm" width={60} />
              {lines.map((l) => (
                <ReferenceLine key={l.label} y={l.y} stroke={l.c} strokeDasharray="4 4"
                               label={{ value: l.label, fill: l.c, fontSize: 11, position: "insideTopRight" }} />
              ))}
              <Tooltip
                contentStyle={{ border: "1px solid var(--border)", borderRadius: 8, fontSize: 13 }}
                labelFormatter={(t) => fmtTime(Number(t))}
                formatter={(v) => [`${fmtNum(Number(v))} cm`, "Ketinggian"]}
              />
              <Area type="monotone" dataKey="level" stroke="#2563eb" strokeWidth={2} fill="url(#water)"
                    isAnimationActive={false} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
