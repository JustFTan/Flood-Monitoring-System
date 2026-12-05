"use client";

import { useEffect, useState } from "react";
import { apiBase } from "@/lib/api";
import { fmtAgo } from "@/lib/format";
import type { Settings } from "@/lib/types";
import type { useFloodData } from "@/lib/useFloodData";

type Data = ReturnType<typeof useFloodData>;
type Field = { key: keyof Settings; label: string; unit: string; hint?: string };

const GROUPS: { title: string; desc: string; fields: Field[] }[] = [
  {
    title: "Batas ketinggian air",
    desc: "Menentukan klasifikasi status risiko banjir.",
    fields: [
      { key: "sensor_height_cm", label: "Tinggi sensor dari dasar", unit: "cm", hint: "Jarak HC-SR04 ke dasar (titik 0 cm)" },
      { key: "waspada_cm", label: "Batas WASPADA", unit: "cm" },
      { key: "siaga_cm", label: "Batas SIAGA", unit: "cm" },
      { key: "awas_cm", label: "Batas AWAS", unit: "cm" },
    ],
  },
  {
    title: "Analisis & deteksi",
    desc: "Parameter laju kenaikan, prediksi AI, anomali, dan status offline.",
    fields: [
      { key: "rate_threshold_cm_min", label: "Laju kenaikan cepat", unit: "cm/mnt", hint: "Di atas ini status naik 1 tingkat" },
      { key: "rate_window_min", label: "Jendela analisis tren", unit: "menit", hint: "Data untuk laju & prediksi" },
      { key: "anomaly_jump_cm", label: "Batas lonjakan anomali", unit: "cm", hint: "Lonjakan tiba-tiba dianggap error sensor" },
      { key: "offline_after_s", label: "Dianggap offline setelah", unit: "detik" },
    ],
  },
];

export default function SettingsView({ d, now }: { d: Data; now: number }) {
  const [form, setForm] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const settings = d.settings;

  // isi form dari server, kecuali saat pengguna sedang mengubah
  useEffect(() => {
    if (settings && !dirty) setForm(Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, String(v)])));
  }, [settings, dirty]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await d.saveSettings(Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])));
      setDirty(false);
      setMsg({ ok: true, text: "Pengaturan tersimpan." });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const reset = () => { setDirty(false); setMsg(null); };

  return (
    <div className="view">
      <form className="card" onSubmit={submit}>
        {GROUPS.map((g, i) => (
          <div key={g.title} className={`form-group ${i > 0 ? "sep" : ""}`}>
            <div className="form-intro">
              <h2>{g.title}</h2>
              <p className="sub">{g.desc}</p>
            </div>
            <div className="fields">
              {g.fields.map((f) => (
                <label key={f.key} className="field">
                  <span className="field-label">{f.label}</span>
                  <span className="input-unit">
                    <input type="number" step="any" min="0" value={form[f.key] ?? ""}
                           onChange={(e) => { setDirty(true); setForm({ ...form, [f.key]: e.target.value }); }} />
                    <em>{f.unit}</em>
                  </span>
                  {f.hint && <span className="field-hint">{f.hint}</span>}
                </label>
              ))}
            </div>
          </div>
        ))}
        <div className="form-foot">
          {msg && <span className={msg.ok ? "ok" : "err"}>{msg.text}</span>}
          {dirty && <button type="button" className="btn" onClick={reset}>Batal</button>}
          <button className="btn primary" disabled={saving || !dirty}>{saving ? "Menyimpan…" : "Simpan"}</button>
        </div>
      </form>

      <section className="card">
        <div className="card-head"><div><h2>Informasi sistem</h2><p className="sub">Koneksi dan perangkat terdaftar</p></div></div>
        <dl className="kv">
          <div><dt>Backend API</dt><dd className="mono">{apiBase() || "belum diatur"}</dd></div>
          <div><dt>Koneksi</dt><dd style={{ color: d.connected ? "var(--normal)" : "var(--awas)" }}>{d.connected ? "Terhubung" : "Terputus"}</dd></div>
          <div><dt>Notifikasi Telegram</dt><dd>{d.status?.telegram ? "Aktif" : "Tidak aktif"}</dd></div>
          {(d.status?.devices ?? []).map((x) => (
            <div key={x.device_id}>
              <dt>Perangkat {x.device_id}</dt>
              <dd>{x.total.toLocaleString("id-ID")} data · terakhir {fmtAgo(x.last_seen, now)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
