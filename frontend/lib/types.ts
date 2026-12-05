export type Status = "NORMAL" | "WASPADA" | "SIAGA" | "AWAS";

export interface Reading {
  id: number;
  device_id: string;
  ts: number;
  distance_cm: number;
  level_cm: number;
  rate_cm_min: number | null;
  status: Status;
  anomaly: 0 | 1;
  anomaly_note: string | null;
  pred_15_cm: number | null;
  pred_30_cm: number | null;
  eta_awas_min: number | null;
  confidence: number | null;
  rssi: number | null;
  reasons?: string[];
}

export interface Settings {
  sensor_height_cm: number;
  waspada_cm: number;
  siaga_cm: number;
  awas_cm: number;
  rate_threshold_cm_min: number;
  rate_window_min: number;
  anomaly_jump_cm: number;
  offline_after_s: number;
}

export interface Alert {
  id: number;
  ts: number;
  device_id: string;
  type: "STATUS" | "ANOMALY" | "OFFLINE";
  status: Status | null;
  level_cm: number | null;
  message: string;
  acknowledged: 0 | 1;
}

export interface Device {
  device_id: string;
  last_seen: number;
  total: number;
}

export interface Stats {
  n: number;
  min_level: number | null;
  max_level: number | null;
  avg_level: number | null;
  max_rate: number | null;
  anomalies: number | null;
}

export interface StatusResponse {
  latest: Reading | null;
  online: boolean;
  devices: Device[];
  stats_24h: Stats;
  settings: Settings;
  telegram: boolean;
  server_time: number;
}

export const STATUS_META: Record<Status, { label: string; color: string; advice: string }> = {
  NORMAL: {
    label: "NORMAL",
    color: "var(--normal)",
    advice: "Kondisi aman. Ketinggian air dalam batas normal.",
  },
  WASPADA: {
    label: "WASPADA",
    color: "var(--waspada)",
    advice: "Air mulai naik. Pantau perkembangan dan siapkan barang-barang penting.",
  },
  SIAGA: {
    label: "SIAGA",
    color: "var(--siaga)",
    advice: "Potensi banjir tinggi. Amankan barang berharga dan siapkan jalur evakuasi.",
  },
  AWAS: {
    label: "AWAS",
    color: "var(--awas)",
    advice: "Bahaya banjir! Segera evakuasi ke tempat yang lebih tinggi.",
  },
};

/** Warna penanda alert: status -> warna status; anomali -> ungu; offline -> abu-abu. */
export const alertColor = (a: Pick<Alert, "type" | "status">) =>
  a.type === "STATUS" && a.status ? STATUS_META[a.status].color
    : a.type === "ANOMALY" ? "#9333ea" : "var(--muted)";

export const STATUS_ORDER: Status[] = ["NORMAL", "WASPADA", "SIAGA", "AWAS"];
