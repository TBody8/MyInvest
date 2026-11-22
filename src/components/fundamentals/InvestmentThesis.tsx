"use client";

import { useEffect, useState } from "react";

const fields = [
  ["reason", "Por qué me interesa", "Mi argumento de inversión, separado del precio de hoy."],
  ["advantage", "Ventaja que quiero comprobar", "Qué diferencia al negocio y qué evidencia respalda esa hipótesis."],
  ["watch", "Qué vigilar", "Hasta tres variables concretas y sus referencias."],
  ["invalidate", "Qué invalidaría mi tesis", "Condiciones que me harían revisar mi opinión."],
] as const;
type Notes = Record<typeof fields[number][0], string>;
const empty: Notes = { reason: "", advantage: "", watch: "", invalidate: "" };

export default function InvestmentThesis({ symbol, onDirtyChange, onOpenAnalyst }: { symbol: string; onDirtyChange: (dirty: boolean) => void; onOpenAnalyst?: () => void }) {
  const key = `investment-thesis-v1:${symbol}`;
  const [notes, setNotes] = useState<Notes>(empty);
  const [saved, setSaved] = useState<Notes>(empty);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = JSON.stringify(notes) !== JSON.stringify(saved);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!parsed.notes || !fields.every(([id]) => typeof parsed.notes[id] === "string") ||
          typeof parsed.updatedAt !== "string" || !Number.isFinite(Date.parse(parsed.updatedAt))) throw new Error();
        const loaded = Object.fromEntries(fields.map(([id]) => [id, parsed.notes[id]])) as Notes;
        setNotes(loaded); setSaved(loaded); setUpdatedAt(parsed.updatedAt);
      }
    } catch { setError("No se pudo leer la tesis guardada. No se sobrescribirá automáticamente."); }
    setReady(true);
  }, [key]);
  function save() {
    try {
      const time = new Date().toISOString();
      localStorage.setItem(key, JSON.stringify({ notes, updatedAt: time }));
      setSaved({ ...notes }); setUpdatedAt(time); setEditing(false); setError(""); setNotice("Tesis guardada en este navegador.");
    } catch { setError("No se pudo guardar. Conserva una copia antes de salir; el almacenamiento puede estar bloqueado o lleno."); }
  }
  function download() {
    const blob = new Blob([JSON.stringify({ symbol, notes, updatedAt, exportedAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = `tesis-${symbol.replace(/[^a-z0-9.-]/gi, "_")}.json`; link.click();
    URL.revokeObjectURL(url);
  }
  const hasNotes = fields.some(([id]) => saved[id].trim());
  return <section aria-label="Mi tesis de inversión" className="rounded-xl border border-white/10 p-4 space-y-4">
    <div className="flex justify-between flex-wrap gap-2">
      <h2 className="text-sm font-semibold">Mi tesis · {symbol}</h2>
      {updatedAt && <span className="text-[11px] text-zinc-500">Última revisión: {new Date(updatedAt).toLocaleDateString("es-ES")}</span>}
    </div>
    <p className="text-xs text-zinc-400">Notas personales, no datos del proveedor. Se guardan solo en este navegador; no se sincronizan. Revísalas después de cada resultado trimestral.</p>
    {onOpenAnalyst && <button onClick={onOpenAnalyst} className="text-xs text-violet-200 hover:underline">Consultar con IA · la tesis solo se envía al autorizar su contraste</button>}
    {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
    {notice && <p role="status" className="text-xs text-sky-200">{notice}</p>}
    {dirty && <p role="status" className="text-xs text-amber-200">Cambios sin guardar.</p>}
    {!editing && !hasNotes && <button disabled={!ready} onClick={() => setEditing(true)} className="rounded-lg border border-sky-400/20 bg-sky-400/10 px-3 py-2 text-xs text-sky-200">Crear mi tesis</button>}
    {(editing || hasNotes) && <div className="grid sm:grid-cols-2 gap-3">
      {fields.map(([id, title, placeholder]) => <div key={id} className="rounded-lg border border-white/5 bg-white/[0.02] p-3 space-y-2">
        {editing ? <><label htmlFor={`thesis-${id}`} className="text-xs font-medium block">{title}</label>
          <textarea id={`thesis-${id}`} maxLength={4000} rows={4} value={notes[id]} placeholder={placeholder}
            onChange={e => setNotes({ ...notes, [id]: e.target.value })}
            className="w-full rounded-lg bg-black/20 border border-white/10 p-2 text-xs text-zinc-200 resize-y focus:outline-none focus:ring-1 focus:ring-sky-400/50" /></>
          : <><h3 className="text-xs font-medium">{title}</h3><p className="text-xs text-zinc-400 whitespace-pre-wrap break-words">{saved[id] || "Sin completar."}</p></>}
      </div>)}
    </div>}
    {editing ? <div className="flex gap-3 text-xs">
      <button onClick={save} className="rounded-lg bg-sky-400/10 border border-sky-400/20 px-3 py-2 text-sky-200">Guardar tesis</button>
      <button onClick={() => { setNotes({ ...saved }); setEditing(false); setError(""); }} className="text-zinc-400">Cancelar</button>
      <button onClick={download} className="text-zinc-400 underline">Descargar copia</button>
    </div> : hasNotes && <div className="flex gap-4 text-xs">
      <button onClick={() => { setEditing(true); setNotice(""); }} className="text-sky-200">Editar o revisar tesis</button>
      <button onClick={download} className="text-zinc-400 underline">Descargar copia</button>
    </div>}
  </section>;
}
