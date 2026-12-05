"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AlertList from "./AlertsPanel";
import LevelChart from "./LevelChart";
import StatusPill from "./StatusPill";
import { api } from "@/lib/api";
import { fmtDateTime, fmtNum } from "@/lib/format";
import type { Reading } from "@/lib/types";
import type { useFloodData } from "@/lib/useFloodData";

type Data = ReturnType<typeof useFloodData>;

const RANGES = [
  { m: 60, label: "1 jam", hours: 1 },
  { m: 360, label: "6 jam", hours: 6 },
  { m: 1440, label: "24 jam", hours: 24 },
  { m: 10080, label: "7 hari", hours: 168 },
];
const PAGE = 15;

export default function HistoryView({ d }: { d: Data }) {
  const [sub, setSub] = useState<"data" | "alerts">("data");
  const [range, setRange] = useState(RANGES[2]);
  const [rows, setRows] = useState<Reading[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await api.readings(range.m, d.deviceId || undefined));
    } catch {
      /* pesan error koneksi sudah ditampilkan di header */
    } finally {
      setLoading(false);
    }
  }, [range, d.deviceId]);

  useEffect(() => {
    setPage(0);
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [load]);

  const summary = useMemo(() => {
    const v = rows.filter((r) => !r.anomaly).map((r) => r.level_cm);
    return {
      n: rows.length,
      min: v.length ? Math.min(...v) : null,
      max: v.length ? Math.max(...v) : null,
      avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null,
      anom: rows.length - v.length,
    };
  }, [rows]);

  const table = useMemo(() => [...rows].reverse(), [rows]);
  const pages = Math.max(1, Math.ceil(table.length / PAGE));
  const pageRows = table.slice(page * PAGE, page * PAGE + PAGE);
  const unread = d.alerts.filter((a) => !a.acknowledged).length;

  return (
    <div className="view">
      <div className="toolbar">
        <div className="seg">
          <button className={sub === "data" ? "on" : ""} onClick={() => setSub("data")}>Data sensor</button>
          <button className={sub === "alerts" ? "on" : ""} onClick={() => setSub("alerts")}>
            Notifikasi{unread > 0 ? ` (${unread})` : ""}
          </button>
        </div>
        {sub === "data" && (
          <div className="toolbar-right">
            <div className="seg">
              {RANGES.map((r) => (
                <button key={r.m} className={range.m === r.m ? "on" : ""} onClick={() => setRange(r)}>{r.label}</button>
              ))}
            </div>
            <a className="btn" href={api.exportUrl(range.hours, d.deviceId || undefined)}>⬇ Unduh CSV</a>
          </div>
        )}
      </div>

      {sub === "data" ? (
        <>
          <section className="tiles">
            <div className="tile"><div className="tile-label">Jumlah data</div><div className="tile-value">{summary.n.toLocaleString("id-ID")}</div><div className="tile-sub">titik pada grafik</div></div>
            <div className="tile"><div className="tile-label">Terendah</div><div className="tile-value">{fmtNum(summary.min)}<small>cm</small></div><div className="tile-sub">{range.label} terakhir</div></div>
            <div className="tile"><div className="tile-label">Tertinggi</div><div className="tile-value">{fmtNum(summary.max)}<small>cm</small></div><div className="tile-sub">{range.label} terakhir</div></div>
            <div className="tile"><div className="tile-label">Rata-rata</div><div className="tile-value">{fmtNum(summary.avg)}<small>cm</small></div><div className="tile-sub">{summary.anom} anomali diabaikan</div></div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h2>Grafik riwayat ketinggian air</h2>
                <p className="sub">{range.label} terakhir{loading ? " · memuat…" : ""}</p>
              </div>
            </div>
            <LevelChart readings={rows} settings={d.settings} rangeMin={range.m} height={280} />
          </section>

          <section className="card flush">
            <div className="card-head pad">
              <div>
                <h2>Tabel data</h2>
                <p className="sub">
                  Terbaru di atas{range.m > 60 ? " · rentang panjang dirata-rata per interval waktu" : ""}
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th className="num">Ketinggian</th>
                    <th className="num">Jarak sensor</th>
                    <th className="num">Laju</th>
                    <th>Status</th>
                    <th>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.length === 0 && (
                    <tr><td colSpan={6} className="empty small">Belum ada data.</td></tr>
                  )}
                  {pageRows.map((r) => (
                    <tr key={r.id} className={r.anomaly ? "anom" : ""}>
                      <td>{fmtDateTime(r.ts)}</td>
                      <td className="num"><b>{fmtNum(r.level_cm)}</b> cm</td>
                      <td className="num">{fmtNum(r.distance_cm)} cm</td>
                      <td className="num">{fmtNum(r.rate_cm_min, 2)} cm/mnt</td>
                      <td><StatusPill status={r.status} /></td>
                      <td className="muted">{r.anomaly ? `Anomali: ${r.anomaly_note}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span>Halaman {page + 1} dari {pages}</span>
              <div>
                <button className="btn small" disabled={page === 0} onClick={() => setPage(page - 1)}>‹ Sebelumnya</button>
                <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Berikutnya ›</button>
              </div>
            </div>
          </section>
        </>
      ) : (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Riwayat notifikasi</h2>
              <p className="sub">50 notifikasi terakhir</p>
            </div>
            {unread > 0 && <button className="btn" onClick={d.ackAll}>Tandai semua dibaca</button>}
          </div>
          <AlertList alerts={d.alerts} onAck={d.ack} />
        </section>
      )}
    </div>
  );
}
