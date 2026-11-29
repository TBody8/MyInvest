"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Sparkles, Trash2, Upload } from "lucide-react";
import {
  EMPTY_THESIS_NOTES,
  THESIS_FIELDS,
  THESIS_KEY_PREFIX,
  hasAnyThesisNote,
  parseStoredThesis,
  validateThesisNotes,
  type ThesisNotes,
} from "@/lib/investmentThesis";
import { formatShortDateEs } from "@/lib/fundamentalFormat";

function readLocalThesis(symbol: string) {
  try {
    const upperKey = `${THESIS_KEY_PREFIX}${symbol.toUpperCase()}`;
    const raw = localStorage.getItem(upperKey) ?? localStorage.getItem(`${THESIS_KEY_PREFIX}${symbol}`);
    if (!raw) return { raw: null, parsed: null };
    return { raw, parsed: parseStoredThesis(raw) };
  } catch {
    return { raw: null, parsed: null };
  }
}

function writeLocalThesis(symbol: string, notes: ThesisNotes, updatedAt: string) {
  try {
    localStorage.setItem(
      `${THESIS_KEY_PREFIX}${symbol.toUpperCase()}`,
      JSON.stringify({ notes, updatedAt }),
    );
  } catch {
    // El servidor es la fuente primaria; ignoramos fallos de cuota en localStorage.
  }
}

function removeLocalThesis(symbol: string) {
  try {
    localStorage.removeItem(`${THESIS_KEY_PREFIX}${symbol.toUpperCase()}`);
    localStorage.removeItem(`${THESIS_KEY_PREFIX}${symbol}`);
  } catch {
    // noop
  }
}

export default function InvestmentThesis({
  symbol,
  onDirtyChange,
  onOpenAnalyst,
}: {
  symbol: string;
  onDirtyChange: (dirty: boolean) => void;
  onOpenAnalyst?: () => void;
}) {
  const [notes, setNotes] = useState<ThesisNotes>(EMPTY_THESIS_NOTES);
  const [saved, setSaved] = useState<ThesisNotes>(EMPTY_THESIS_NOTES);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const dirty = JSON.stringify(notes) !== JSON.stringify(saved);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    let active = true;

    async function load() {
      setReady(false);
      setEditing(false);
      setConfirmDelete(false);
      setError("");
      setNotice("");
      setNotes(EMPTY_THESIS_NOTES);
      setSaved(EMPTY_THESIS_NOTES);
      setUpdatedAt(null);

      try {
        const res = await fetch(`/api/fundamentals/thesis?ticker=${encodeURIComponent(symbol)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("No se pudo consultar la tesis en el servidor.");
        const json = await res.json();
        if (!active) return;

        if (json?.thesis?.notes) {
          const validNotes = validateThesisNotes(json.thesis.notes);
          const serverUpdatedAt =
            typeof json.thesis.updatedAt === "string" ? json.thesis.updatedAt : new Date().toISOString();
          setNotes(validNotes);
          setSaved(validNotes);
          setUpdatedAt(serverUpdatedAt);
          writeLocalThesis(symbol, validNotes, serverUpdatedAt);
        } else {
          const { raw, parsed } = readLocalThesis(symbol);
          if (parsed && hasAnyThesisNote(parsed.notes)) {
            setNotes(parsed.notes);
            setSaved(parsed.notes);
            setUpdatedAt(parsed.updatedAt);
            // Migrar automáticamente la tesis local previa al servidor SQLite
            try {
              const migrateRes = await fetch("/api/fundamentals/thesis", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  ticker: symbol,
                  notes: parsed.notes,
                  updatedAt: parsed.updatedAt,
                }),
              });
              if (active && migrateRes.ok) {
                setNotice("Tesis sincronizada en el servidor.");
              }
            } catch {
              // Se mantiene cargada desde la copia local; se sincronizará al guardar.
            }
          } else if (raw && !parsed) {
            setError("No se pudo leer la copia local previa. No se sobrescribirá automáticamente.");
          }
        }
      } catch {
        if (!active) return;
        const { parsed } = readLocalThesis(symbol);
        if (parsed && hasAnyThesisNote(parsed.notes)) {
          setNotes(parsed.notes);
          setSaved(parsed.notes);
          setUpdatedAt(parsed.updatedAt);
          setError("No se pudo conectar con el servidor; mostrando la copia guardada en este navegador.");
        } else {
          setError("No se pudo conectar con el servidor para cargar tu tesis.");
        }
      } finally {
        if (active) setReady(true);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [symbol]);

  async function save() {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const validated = validateThesisNotes(notes);
      const time = new Date().toISOString();
      const res = await fetch("/api/fundamentals/thesis", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: symbol, notes: validated, updatedAt: time }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo guardar la tesis en el servidor.");
      }
      const persistedAt = typeof json?.thesis?.updatedAt === "string" ? json.thesis.updatedAt : time;
      writeLocalThesis(symbol, validated, persistedAt);
      setNotes(validated);
      setSaved(validated);
      setUpdatedAt(persistedAt);
      setEditing(false);
      setNotice("Tesis guardada y sincronizada en tu servidor.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No se pudo guardar la tesis. Exporta una copia antes de salir.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteThesis() {
    setDeleting(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/fundamentals/thesis?ticker=${encodeURIComponent(symbol)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo eliminar la tesis del servidor.");
      }
      removeLocalThesis(symbol);
      setNotes(EMPTY_THESIS_NOTES);
      setSaved(EMPTY_THESIS_NOTES);
      setUpdatedAt(null);
      setEditing(false);
      setConfirmDelete(false);
      setNotice("Tesis eliminada del servidor y de este navegador.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo eliminar la tesis.");
    } finally {
      setDeleting(false);
    }
  }

  function download() {
    const blob = new Blob(
      [JSON.stringify({ symbol, notes, updatedAt, exportedAt: new Date().toISOString() }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tesis-${symbol.replace(/[^a-z0-9.-]/gi, "_")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawNotes = parsed && typeof parsed === "object" && "notes" in parsed ? parsed.notes : parsed;
      const validated = validateThesisNotes(rawNotes);
      setNotes(validated);
      setEditing(true);
      setConfirmDelete(false);
      setNotice("Copia JSON cargada. Revisa los campos y pulsa «Guardar tesis» para sincronizarla.");
    } catch (e) {
      setError(
        e instanceof Error
          ? `Archivo no válido: ${e.message}`
          : "No se pudo leer el archivo JSON de la tesis.",
      );
    }
  }

  const hasNotes = hasAnyThesisNote(saved);
  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:ring-offset-1 focus-visible:ring-offset-[#080b11]";

  return (
    <section
      aria-label="Mi tesis de inversión"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <h2 className="text-sm font-semibold text-white">
          Mi tesis · <span className="font-mono tabular-nums text-sky-300">{symbol}</span>
        </h2>
        {updatedAt && (
          <span className="text-xs text-zinc-400">
            Última revisión:{" "}
            <time dateTime={updatedAt} className="font-mono tabular-nums text-zinc-300">
              {formatShortDateEs(updatedAt)}
            </time>
          </span>
        )}
      </div>

      <p className="text-xs leading-relaxed text-zinc-400">
        Notas personales independientes de los datos del proveedor. Se guardan en tu servidor para
        mantenerlas sincronizadas entre móvil y PC, y solo se envían a la IA si autorizas
        explícitamente su contraste.
      </p>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-lg border border-sky-400/20 bg-sky-400/10 px-3 py-2 text-xs text-sky-200"
        >
          {notice}
        </p>
      )}
      {dirty && (
        <p role="status" className="text-xs text-amber-300">
          Tienes cambios sin guardar.
        </p>
      )}

      {!ready && (
        <p className="text-xs text-zinc-400 py-2" role="status">
          Cargando tesis guardada…
        </p>
      )}

      {ready && (editing || hasNotes) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {THESIS_FIELDS.map(([id, title, placeholder]) => (
            <div
              key={id}
              className="rounded-lg border border-white/[0.07] bg-[#080b11]/60 p-3.5 space-y-2"
            >
              {editing ? (
                <>
                  <label htmlFor={`thesis-${id}`} className="text-xs font-medium text-zinc-200 block">
                    {title}
                  </label>
                  <textarea
                    id={`thesis-${id}`}
                    maxLength={4000}
                    rows={4}
                    value={notes[id]}
                    placeholder={placeholder}
                    onChange={(e) => setNotes({ ...notes, [id]: e.target.value })}
                    className={`w-full rounded-lg bg-[#080b11] border border-white/[0.1] p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 resize-y ${focusRing}`}
                  />
                </>
              ) : (
                <>
                  <h3 className="text-xs font-medium text-zinc-200">{title}</h3>
                  <p className="text-xs leading-relaxed text-zinc-400 whitespace-pre-wrap break-words">
                    {saved[id].trim() ? saved[id] : "Sin completar."}
                  </p>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {confirmDelete && (
        <div
          role="alertdialog"
          aria-label="Confirmar eliminación de tesis"
          className="rounded-lg border border-rose-400/25 bg-rose-500/10 p-3.5 space-y-3"
        >
          <p className="text-xs text-rose-100">
            ¿Eliminar la tesis de <span className="font-mono">{symbol}</span> del servidor y de este
            navegador? Esta acción no se puede deshacer.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDeleteThesis()}
              className={`rounded-lg border border-rose-400/35 bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/30 disabled:opacity-50 transition-colors ${focusRing}`}
            >
              {deleting ? "Eliminando…" : "Confirmar eliminación"}
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => setConfirmDelete(false)}
              className={`rounded-lg border border-white/[0.08] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.05] disabled:opacity-50 transition-colors ${focusRing}`}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={(e) => void handleImportFile(e)}
        aria-label="Importar copia JSON de la tesis"
      />

      {/* Barra de acciones bien estructurada para evitar colisiones en desktop y móvil */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-2.5">
          {!editing && !hasNotes && (
            <button
              type="button"
              disabled={!ready}
              onClick={() => {
                setEditing(true);
                setNotice("");
              }}
              className={`rounded-lg border border-sky-400/30 bg-sky-400/15 px-3.5 py-2 text-xs font-medium text-sky-100 hover:bg-sky-400/20 disabled:opacity-40 transition-colors ${focusRing}`}
            >
              Crear mi tesis
            </button>
          )}

          {editing && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void save()}
                className={`rounded-lg border border-sky-400/30 bg-sky-400/15 px-3.5 py-2 text-xs font-medium text-sky-100 hover:bg-sky-400/20 disabled:opacity-50 transition-colors ${focusRing}`}
              >
                {saving ? "Guardando…" : "Guardar tesis"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setNotes({ ...saved });
                  setEditing(false);
                  setError("");
                }}
                className={`rounded-lg border border-white/[0.08] px-3 py-2 text-xs text-zinc-300 hover:bg-white/[0.05] disabled:opacity-50 transition-colors ${focusRing}`}
              >
                Cancelar
              </button>
            </>
          )}

          {!editing && hasNotes && (
            <button
              type="button"
              onClick={() => {
                setEditing(true);
                setConfirmDelete(false);
                setNotice("");
              }}
              className={`rounded-lg border border-sky-400/30 bg-sky-400/10 px-3.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-400/20 transition-colors ${focusRing}`}
            >
              Editar o revisar tesis
            </button>
          )}

          {onOpenAnalyst && (
            <button
              type="button"
              onClick={onOpenAnalyst}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-violet-400/25 bg-violet-400/10 px-3 py-2 text-xs font-medium text-violet-200 hover:bg-violet-400/15 transition-colors ${focusRing}`}
            >
              <Sparkles aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>Contrastar con IA</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <button
            type="button"
            disabled={!ready}
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.04] disabled:opacity-40 transition-colors ${focusRing}`}
          >
            <Upload aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
            <span>Importar JSON</span>
          </button>

          {(hasNotes || editing) && (
            <button
              type="button"
              onClick={download}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors ${focusRing}`}
            >
              <Download aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>Exportar JSON</span>
            </button>
          )}

          {hasNotes && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-rose-400/20 px-2.5 py-1.5 text-rose-300 hover:bg-rose-500/10 transition-colors ${focusRing}`}
            >
              <Trash2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>Eliminar tesis</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
