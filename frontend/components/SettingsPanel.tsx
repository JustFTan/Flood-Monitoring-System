"use client";

import { useEffect, useState } from "react";
import type { Settings } from "@/lib/types";

const FIELDS: { key: keyof Settings; label: string; unit: string; hint: string }[] = [
  { key: "sensor_height_cm", label: "Tinggi sensor dari dasar", unit: "cm", hint: "Jarak HC-SR04 ke dasar sungai/wadah (titik 0 cm)" },
  { key: "waspada_cm", label: "Batas WASPADA", unit: "cm", hint: "" },
  { key: "siaga_cm", label: "Batas SIAGA", unit: "cm", hint: "" },
  { key: "awas_cm", label: "Batas AWAS", unit: "cm", hint: "" },
  { key: "rate_threshold_cm_min", label: "Laju kenaikan cepat", unit: "cm/mnt", hint: "Di atas ini status naik 1 tingkat" },
  { key: "rate_window_min", label: "Jendela analisis tren", unit: "menit", hint: "Data untuk menghitung laju & prediksi" },
  { key: "anomaly_jump_cm", label: "Batas lonjakan anomali", unit: "cm", hint: "Lonjakan tiba-tiba di atas ini dianggap error sensor" },
  { key: "offline_after_s", label: "Dianggap offline setelah", unit: "detik", hint: "" },
];

export default function SettingsPanel({
  settings, onSave,
}: { settings: Settings | null; onSave: (s: Partial<Settings>) => Promise<Settings> }) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings) setForm(Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, String(v)])));
  }, [settings]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const payload = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)]));
      await onSave(payload);
      setMsg({ ok: true, text: "Pengaturan tersimpan." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-head"><h2>Pengaturan Ambang Batas</h2></div>
      <form className="settings" onSubmit={submit}>
        {FIELDS.map((f) => (
          <label key={f.key} className="field">
            <span className="field-label">{f.label}</span>
            <span className="field-input">
              <input type="number" step="any" min="0" value={form[f.key] ?? ""}
                     onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              <em>{f.unit}</em>
            </span>
            {f.hint && <span className="field-hint">{f.hint}</span>}
          </label>
        ))}
        <div className="settings-foot">
          {msg && <span className={msg.ok ? "ok" : "err"}>{msg.text}</span>}
          <button className="btn" disabled={saving}>{saving ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </div>
  );
}
