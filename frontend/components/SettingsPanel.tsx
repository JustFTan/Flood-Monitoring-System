"use client";

import { useEffect, useState } from "react";
import type { Settings } from "@/lib/types";

// Hanya pengaturan utama; pengaturan lanjutan tetap memakai nilai yang tersimpan di backend.
const FIELDS: { key: keyof Settings; label: string }[] = [
  { key: "sensor_height_cm", label: "Tinggi sensor dari dasar (cm)" },
  { key: "waspada_cm", label: "Batas WASPADA (cm)" },
  { key: "siaga_cm", label: "Batas SIAGA (cm)" },
  { key: "awas_cm", label: "Batas AWAS (cm)" },
];

export default function SettingsPanel({
  settings, onSave,
}: { settings: Settings | null; onSave: (s: Partial<Settings>) => Promise<Settings> }) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // isi form dari server, kecuali saat pengguna sedang mengetik
  useEffect(() => {
    if (settings && !dirty) {
      setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(settings[f.key])])));
    }
  }, [settings, dirty]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await onSave(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])));
      setDirty(false);
      setMsg({ ok: true, text: "Tersimpan." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <details className="card">
      <summary>Pengaturan batas ketinggian</summary>
      <form className="settings" onSubmit={submit}>
        {FIELDS.map((f) => (
          <label key={f.key}>
            {f.label}
            <input type="number" step="any" min="0" value={form[f.key] ?? ""}
                   onChange={(e) => { setDirty(true); setForm({ ...form, [f.key]: e.target.value }); }} />
          </label>
        ))}
        <div className="settings-foot">
          {msg && <span className={msg.ok ? "ok" : "err"}>{msg.text}</span>}
          <button className="btn primary" disabled={saving}>{saving ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>
    </details>
  );
}
