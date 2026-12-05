"use client";

import { useMemo } from "react";
import {
  Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Reading, Settings } from "@/lib/types";
import { fmtNum, fmtTime } from "@/lib/format";

const RANGES = [
  { m: 15, label: "15 mnt" },
  { m: 60, label: "1 jam" },
  { m: 1440, label: "24 jam" },
];

type Point = { ts: number; level?: number; pred?: number; anom?: number; note?: string };

export default function LevelChart({
  readings, settings, rangeMin, setRangeMin,
}: {
  readings: Reading[]; settings: Settings | null; rangeMin: number; setRangeMin: (m: number) => void;
}) {
  const H = settings?.sensor_height_cm ?? 100;

  const data = useMemo<Point[]>(() => {
    const pts: Point[] = readings.map((r) =>
      r.anomaly
        ? { ts: r.ts, anom: Math.max(0, Math.min(H, r.level_cm)), note: r.anomaly_note ?? "" }
        : { ts: r.ts, level: r.level_cm },
    );
    // garis prediksi AI: dari titik valid terakhir ke +15 dan +30 menit
    const last = [...readings].reverse().find((r) => !r.anomaly);
    if (last && last.pred_15_cm !== null) {
      pts.push({ ts: last.ts, pred: last.level_cm });
      pts.push({ ts: last.ts + 15 * 60000, pred: last.pred_15_cm });
      if (last.pred_30_cm !== null) pts.push({ ts: last.ts + 30 * 60000, pred: last.pred_30_cm });
    }
    return pts.sort((a, b) => a.ts - b.ts);
  }, [readings, H]);

  const lines = settings
    ? [
        { y: settings.waspada_cm, c: "var(--waspada)", label: "Waspada" },
        { y: settings.siaga_cm, c: "var(--siaga)", label: "Siaga" },
        { y: settings.awas_cm, c: "var(--awas)", label: "Awas" },
      ]
    : [];
  const hasAnom = readings.some((r) => r.anomaly);
  // sumbu waktu: rentang terpilih + sepertiganya ke depan untuk garis prediksi
  const now = Date.now();
  const xDomain = [now - rangeMin * 60000, now + (rangeMin * 60000) / 3];
  const xTicks = Array.from({ length: 5 }, (_, i) => xDomain[0] + ((xDomain[1] - xDomain[0]) * i) / 4);

  return (
    <section className="card">
      <div className="card-head">
        <h2>Grafik riwayat &amp; prediksi</h2>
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
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis
                dataKey="ts" type="number" scale="time" domain={xDomain} ticks={xTicks} allowDataOverflow
                tickFormatter={(t) => (rangeMin <= 15 ? fmtTime(t) : fmtTime(t).slice(0, 5))}
                stroke="var(--muted)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={50}
              />
              <YAxis domain={[0, H]} stroke="var(--muted)" tick={{ fontSize: 11 }}
                     tickLine={false} axisLine={false} unit=" cm" width={60} />
              {lines.map((l) => (
                <ReferenceLine key={l.label} y={l.y} ifOverflow="extendDomain" stroke={l.c} strokeDasharray="4 4"
                               label={{ value: l.label, fill: l.c, fontSize: 11, position: "insideTopLeft" }} />
              ))}
              <ReferenceLine x={now} stroke="var(--muted)" strokeOpacity={0.5}
                             label={{ value: "sekarang", fill: "var(--muted)", fontSize: 10, position: "insideTopRight" }} />
              <Tooltip
                contentStyle={{ border: "1px solid var(--border)", borderRadius: 8, fontSize: 13 }}
                labelFormatter={(t) => fmtTime(Number(t))}
                formatter={(v, name, item) => {
                  const p = item.payload as Point;
                  if (name === "anom") return [`${fmtNum(Number(v))} cm — ${p.note}`, "Anomali"];
                  return [`${fmtNum(Number(v))} cm`, name === "pred" ? "Prediksi AI" : "Ketinggian"];
                }}
              />
              <Area type="monotone" dataKey="level" stroke="#2563eb" strokeWidth={2} fill="url(#water)"
                    connectNulls isAnimationActive={false} dot={false} />
              <Line type="linear" dataKey="pred" stroke="#9333ea" strokeWidth={2} strokeDasharray="6 4"
                    connectNulls isAnimationActive={false} dot={{ r: 3, fill: "#9333ea" }} />
              <Scatter dataKey="anom" fill="var(--awas)" shape="cross" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="legend">
        <span><i style={{ background: "#2563eb" }} />Ketinggian air</span>
        <span><i style={{ background: "#9333ea" }} />Prediksi AI (15 &amp; 30 menit)</span>
        {hasAnom && <span><b style={{ color: "var(--awas)", marginRight: 6 }}>✕</b>Pembacaan anomali (diabaikan)</span>}
      </div>
    </section>
  );
}
