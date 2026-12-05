import type { Alert, Reading, Settings, StatusResponse } from "./types";

/** URL backend dari env NEXT_PUBLIC_API_URL (ditanam saat build). Wajib diisi saat deploy ke Vercel. */
export const API_URL_FROM_ENV = (process.env.NEXT_PUBLIC_API_URL || "").trim().replace(/\/+$/, "");

/** true jika dashboard dibuka dari localhost / IP jaringan lokal (mode development). */
function isLocalHost(h: string): boolean {
  return (
    h === "localhost" || h === "127.0.0.1" || h.endsWith(".local") ||
    /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h)
  );
}

/**
 * Alamat backend:
 *  1. NEXT_PUBLIC_API_URL jika diisi (produksi / Vercel).
 *  2. Lokal saja: host yang sama di port 8000 (backend uvicorn di laptop yang sama).
 *  3. Selain itu: kosong -> dashboard menampilkan pesan bahwa env belum diisi.
 */
export function apiBase(): string {
  if (API_URL_FROM_ENV) return API_URL_FROM_ENV;
  if (typeof window === "undefined") return "http://localhost:8000";
  const h = window.location.hostname;
  return isLocalHost(h) ? `${window.location.protocol}//${h}:8000` : "";
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const base = apiBase();
  if (!base) throw new Error("NEXT_PUBLIC_API_URL belum diisi");
  const res = await fetch(base + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      msg = body.detail || body.error || msg;
    } catch {}
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

const q = (deviceId?: string) => (deviceId ? `&device_id=${encodeURIComponent(deviceId)}` : "");

export const api = {
  status: (deviceId?: string) =>
    req<StatusResponse>(`/api/status?${deviceId ? `device_id=${encodeURIComponent(deviceId)}` : ""}`),
  readings: (minutes: number, deviceId?: string) =>
    req<Reading[]>(`/api/readings?minutes=${minutes}&max_points=1500${q(deviceId)}`),
  alerts: (limit = 50) => req<Alert[]>(`/api/alerts?limit=${limit}`),
  ack: (id: number) => req(`/api/alerts/${id}/ack`, { method: "POST" }),
  ackAll: () => req(`/api/alerts/ack-all`, { method: "POST" }),
  saveSettings: (s: Partial<Settings>) =>
    req<{ ok: boolean; settings: Settings }>(`/api/settings`, { method: "PUT", body: JSON.stringify(s) }),
  exportUrl: (hours: number, deviceId?: string) => `${apiBase()}/api/export.csv?hours=${hours}${q(deviceId)}`,
};
