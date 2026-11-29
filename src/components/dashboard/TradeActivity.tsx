"use client";

import { useState } from "react";
import type { ChartEvent } from "@/types/trading212";

interface TradeActivityProps {
  events?: ChartEvent[];
  notice?: string;
}

export default function TradeActivity({ events = [], notice }: TradeActivityProps) {
  const [showAll, setShowAll] = useState(false);
  const safeEvents = Array.isArray(events) ? events : [];
  const visible = showAll ? safeEvents : safeEvents.slice(0, 12);

  return (
    <section className="border-t border-white/[0.06] pt-4 pb-2" aria-label="Compras y ventas">
      <h2 className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 mb-2">
        Compras y ventas registradas
      </h2>
      {notice && <p role="status" className="text-xs text-amber-200 mb-2">{notice}</p>}
      {safeEvents.length === 0 ? (
        <p className="py-3 text-xs text-zinc-400">
          No constan operaciones fechadas en las fuentes disponibles. Esto no confirma que no haya habido compras o ventas.
        </p>
      ) : (
        <>
          <div className="divide-y divide-white/[0.06]">
            {visible.map(event => (
              <div key={event.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <span className={`font-semibold ${event.type === "SELL" ? "text-rose-300" : "text-emerald-300"}`}>
                    {event.type === "SELL" ? "Venta" : "Compra"}
                  </span>
                  <span className="ml-2 text-zinc-500 font-mono">{event.broker === "T212" ? "Trading 212" : "Revolut"}</span>
                  <p className="text-zinc-300 break-words mt-0.5">{event.label}</p>
                </div>
                <time dateTime={new Date(event.timestamp).toISOString()} className="shrink-0 text-zinc-500 font-mono text-[10px]">
                  {new Date(event.timestamp).toLocaleDateString("es-ES")}
                </time>
              </div>
            ))}
          </div>
          {safeEvents.length > 12 && (
            <button type="button" onClick={() => setShowAll(value => !value)}
              className="mt-2 text-xs text-sky-300 hover:text-sky-200 underline underline-offset-2">
              {showAll ? "Mostrar menos" : `Ver todas (${safeEvents.length})`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
