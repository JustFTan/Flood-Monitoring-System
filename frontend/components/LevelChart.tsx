"use client";

import { useMemo } from "react";
import {
  Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Reading, Settings } from "@/lib/types";
import { fmtAxis, fmtDateTime, fmtNum } from "@/lib/format";

type Point = { ts: number; level?: number; pred?: number; anom?: number; note?: string };

/** Grafik ketinggian air. showPred = tampilkan garis prediksi AI 15 & 30 menit ke depan. */
export default function LevelChart({
  readings, settings, rangeMin, showPred = false, height = 280,
}: {
  readings: Reading[]; settings: Settings | null; rangeMin: number; showPred?: boolean; height?: number;
}) {
  const H = settings?.sensor_height_cm ?? 100;

  const data = useMemo<Point[]>(() => {
    const pts: Point[] = readings.map((r) =>
      r.anomaly
        ? { ts: r.ts, anom: Math.max(0, Math.min(H, r.level_cm)), note: r.anomaly_note ?? "" }
        : { ts: r.ts, level: r.level_cm },
    );
    const last = [...readings].reverse().find((r) => !r.anomaly);
    if (showPred && last && last.pred_15_cm !== null) {
      pts.push({ ts: last.ts, pred: last.level_cm });
      pts.push({ ts: last.ts + 15 * 60000, pred: last.pred_15_cm });
      if (last.pred_30_cm !== null) pts.push({ ts: last.ts + 30 * 60000, pred: last.pred_30_cm });
    }
    return pts.sort((a, b) => a.ts - b.ts);
  }, [readings, showPred, H]);

  const now = Date.now();
  // Sumbu waktu mulai dari data pertama yang ada (maks. sepanjang rentang terpilih),
  // supaya grafik tidak kosong saat data baru sedikit.
  const firstTs = readings.length ? readings[0].ts : now;
  const start = Math.min(Math.max(now - rangeMin * 60000, firstTs), now - 60000);
  const xDomain = [start, showPred ? now + (now - start) / 3 : now];
  const xTicks = Array.from({ length: 5 }, (_, i) => xDomain[0] + ((xDomain[1] - xDomain[0]) * i) / 4);
  const hasAnom = readings.some((r) => r.anomaly);
  const lastValid = [...readings].reverse().find((r) => !r.anomaly);
  const predNote = lastValid?.pred_15_cm != null
    ? ` (+15 mnt: ${fmtNum(lastValid.pred_15_cm)} cm · +30 mnt: ${fmtNum(lastValid.pred_30_cm)} cm)`
    : "";

  const lines = settings
    ? [
        { y: settings.waspada_cm, c: "var(--waspada)", label: "Waspada" },
        { y: settings.siaga_cm, c: "var(--siaga)", label: "Siaga" },
        { y: settings.awas_cm, c: "var(--awas)", label: "Awas" },
      ]
    : [];

  if (readings.length === 0) {
    return <div className="empty" style={{ height }}>Belum ada data pada rentang waktu ini.</div>;
  }

  return (
    <>
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <defs>
              <linearGradient id="water" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2563eb" stopOpacity={0.18} />
                <stop offset="100%" stopColor="#2563eb" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis
              dataKey="ts" type="number" scale="time" domain={xDomain} ticks={xTicks} allowDataOverflow
              tickFormatter={(t) => fmtAxis(t, (xDomain[1] - xDomain[0]) / 60000)}
              stroke="var(--muted)" tick={{ fontSize: 11 }} tickLine={false} axisLine={false}
            />
            <YAxis domain={[0, H]} stroke="var(--muted)" tick={{ fontSize: 11 }}
                   tickLine={false} axisLine={false} unit=" cm" width={60} />
            {lines.map((l) => (
              <ReferenceLine key={l.label} y={l.y} stroke={l.c} strokeDasharray="4 4"
                             label={{ value: l.label, fill: l.c, fontSize: 11, position: "insideTopLeft" }} />
            ))}
            {showPred && (
              <ReferenceLine x={now} stroke="var(--muted)" strokeOpacity={0.4}
                             label={{ value: "sekarang", fill: "var(--muted)", fontSize: 10, position: "insideTopRight" }} />
            )}
            <Tooltip
              contentStyle={{ border: "1px solid var(--border)", borderRadius: 8, fontSize: 13 }}
              labelFormatter={(t) => fmtDateTime(Number(t))}
              formatter={(v, name, item) => {
                const p = item.payload as Point;
                if (name === "anom") return [`${fmtNum(Number(v))} cm — ${p.note}`, "Anomali"];
                return [`${fmtNum(Number(v))} cm`, name === "pred" ? "Prediksi AI" : "Ketinggian"];
              }}
            />
            <Area type="monotone" dataKey="level" stroke="#2563eb" strokeWidth={2} fill="url(#water)"
                  connectNulls isAnimationActive={false} dot={false} />
            {showPred && (
              <Line type="linear" dataKey="pred" stroke="#9333ea" strokeWidth={2} strokeDasharray="6 4"
                    connectNulls isAnimationActive={false} dot={{ r: 3, fill: "#9333ea" }} />
            )}
            <Scatter dataKey="anom" fill="var(--awas)" shape="cross" isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: "#2563eb" }} />Ketinggian air</span>
        {showPred && (
          <span><i style={{ background: "#9333ea" }} />Prediksi AI{predNote}</span>
        )}
        {hasAnom && <span><b className="x">✕</b>Anomali (diabaikan)</span>}
      </div>
    </>
  );
}
