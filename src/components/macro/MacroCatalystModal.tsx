"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { MacroEvent } from "@/lib/macroCalendar";
import { timeInZone } from "@/lib/calendarTime";

export default function MacroCatalystModal({ event, onClose }: { event: MacroEvent | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (event) {
      if (!el.open) el.showModal();
    } else if (el.open) {
      el.close();
    }
  }, [event]);

  const description = event?.kind === "CPI"
    ? "Publicación del índice de precios al consumo de Estados Unidos."
    : "Reunión de política monetaria. El calendario no implica una decisión concreta de tipos.";

  return (
    <dialog
      ref={dialog}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      aria-label={event?.name || "Catalizador macro"}
      className="w-[calc(100%-2rem)] max-w-md rounded-2xl border border-white/10 bg-[#0e131f] text-zinc-200 p-0 backdrop:bg-black/70"
    >
      {event && (
        <div className="p-5 space-y-4">
          <div className="flex justify-between items-start gap-3">
            <h2 className="text-sm font-semibold">{event.name}</h2>
            <button type="button" aria-label="Cerrar" onClick={onClose} className="p-1 text-zinc-400 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-sky-200">
            {new Date(`${event.date}T12:00:00Z`).toLocaleDateString("es-ES", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
            {event.startsAt ? ` · ${timeInZone(event.startsAt)}` : ""}
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed">{description}</p>
          <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-sky-300 hover:underline">
            Abrir calendario oficial →
          </a>
        </div>
      )}
    </dialog>
  );
}
