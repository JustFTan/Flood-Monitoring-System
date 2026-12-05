export const fmtTime = (ts: number) =>
  new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export const fmtDateTime = (ts: number) =>
  new Date(ts).toLocaleString("id-ID", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });

export const fmtNum = (v: number | null | undefined, digits = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : v.toFixed(digits);

export function fmtAgo(ts: number, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s} dtk lalu`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} mnt lalu`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}

export function fmtEta(min: number | null | undefined) {
  if (min === null || min === undefined) return "—";
  if (min <= 0) return "Sudah AWAS";
  if (min < 1) return "< 1 menit";
  if (min < 60) return `${Math.round(min)} menit`;
  const h = Math.floor(min / 60);
  return `${h} jam ${Math.round(min - h * 60)} mnt`;
}

export const fmtDateShort = (ts: number) =>
  new Date(ts).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Label sumbu waktu grafik sesuai panjang rentang. */
export const fmtAxis = (ts: number, rangeMin: number) =>
  rangeMin <= 15 ? fmtTime(ts) : rangeMin <= 1440 ? fmtTime(ts).slice(0, 5) : fmtDateShort(ts);
