"use client";

import { useMemo } from "react";
import {
  Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine,
  ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis,
} from "recharts";
import type { Reading, Settings } from "@/lib/types";
import { fmtNum, fmtTime } from "@/lib/format";

const RANGES = [
  { m: 15, label: "15 mnt" },
  { m: 60, label: "1 jam" },
  { m: 360, label: "6 jam" },
  { m: 1440, label: "24 jam" },
];

type Point = { ts: number; level?: number; pred?: number; anom?: number; note?: string };

export default function LevelChart({
  readings, settings, rangeMin, setRangeMin, showPred, setShowPred,
}: {
  readings: Reading[]; settings: Settings | null; rangeMin: number;
  setRangeMin: (m: number) => void; showPred: boolean; setShowPred: (v: boolean) => void;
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
      if (rangeMin > 15 && last.pred_30_cm !== null) pts.push({ ts: last.ts + 30 * 60000, pred: last.pred_30_cm });
    }
    return pts.sort((a, b) => a.ts - b.ts);
  }, [readings, showPred, rangeMin, H]);

  const now = Date.now();
  const xMin = now - rangeMin * 60000;
  const xMax = data.length ? Math.max(now, data[data.length - 1].ts) : now;

  return (
    <div className="panel chart-panel">
      <div className="panel-head">
        <h2>Riwayat &amp; Prediksi Ketinggian Air</h2>
        <div className="seg">
          {RANGES.map((r) => (
            <button key={r.m} className={rangeMin === r.m ? "on" : ""} onClick={() => setRangeMin(r.m)}>
              {r.label}
            </button>
          ))}
          <label className="chk">
            <input type="checkbox" checked={showPred} onChange={(e) => setShowPred(e.target.checked)} />
            Prediksi
          </label>
        </div>
      </div>

      <div className="chart-box">
        {readings.length === 0 ? (
          <div className="empty">Belum ada data pada rentang waktu ini.</div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: -8 }}>
              <defs>
                <linearGradient id="waterFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              {settings && (
                <>
                  <ReferenceArea y1={settings.waspada_cm} y2={settings.siaga_cm} fill="var(--waspada)" fillOpacity={0.06} ifOverflow="hidden" />
                  <ReferenceArea y1={settings.siaga_cm} y2={settings.awas_cm} fill="var(--siaga)" fillOpacity={0.08} ifOverflow="hidden" />
                  <ReferenceArea y1={settings.awas_cm} y2={H} fill="var(--awas)" fillOpacity={0.1} ifOverflow="hidden" />
                </>
              )}
              <CartesianGrid stroke="var(--grid)" vertical={false} />
              <XAxis
                dataKey="ts" type="number" scale="time" domain={[xMin, xMax]} allowDataOverflow
                tickFormatter={(t) => (rangeMin > 60 ? fmtTime(t).slice(0, 5) : fmtTime(t))}
                stroke="var(--muted)" tick={{ fontSize: 11 }} minTickGap={40}
              />
              <YAxis domain={[0, H]} stroke="var(--muted)" tick={{ fontSize: 11 }} unit=" cm" width={64} />
              {settings && (
                <>
                  <ReferenceLine y={settings.waspada_cm} stroke="var(--waspada)" strokeDasharray="4 4" label={{ value: "Waspada", fill: "var(--waspada)", fontSize: 10, position: "insideTopLeft" }} />
                  <ReferenceLine y={settings.siaga_cm} stroke="var(--siaga)" strokeDasharray="4 4" label={{ value: "Siaga", fill: "var(--siaga)", fontSize: 10, position: "insideTopLeft" }} />
                  <ReferenceLine y={settings.awas_cm} stroke="var(--awas)" strokeDasharray="4 4" label={{ value: "Awas", fill: "var(--awas)", fontSize: 10, position: "insideTopLeft" }} />
                </>
              )}
              <ReferenceLine x={now} stroke="var(--muted)" strokeOpacity={0.4} />
              <Tooltip
                contentStyle={{ background: "var(--panel-2)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12 }}
                labelFormatter={(t) => fmtTime(Number(t))}
                formatter={(v, name, item) => {
                  const p = item.payload as Point;
                  if (name === "anom") return [`${fmtNum(Number(v))} cm — ${p.note}`, "Anomali"];
                  return [`${fmtNum(Number(v))} cm`, name === "pred" ? "Prediksi" : "Ketinggian"];
                }}
              />
              <Area type="monotone" dataKey="level" stroke="#38bdf8" strokeWidth={2} fill="url(#waterFill)"
                    connectNulls isAnimationActive={false} dot={false} />
              <Line type="linear" dataKey="pred" stroke="#c084fc" strokeWidth={2} strokeDasharray="6 4"
                    connectNulls isAnimationActive={false} dot={{ r: 3, fill: "#c084fc" }} />
              <Scatter dataKey="anom" fill="var(--awas)" shape="cross" isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="legend">
        <span><i style={{ background: "#38bdf8" }} />Ketinggian air</span>
        <span><i style={{ background: "#c084fc" }} />Prediksi AI</span>
        <span><i className="x">✕</i>Pembacaan anomali (diabaikan)</span>
      </div>
    </div>
  );
}
