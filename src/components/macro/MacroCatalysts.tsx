"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar, ChevronRight } from "lucide-react";
import { nextCatalysts, type MacroCalendar, type MacroEvent } from "@/lib/macroCalendar";
import { timeInZone } from "@/lib/calendarTime";
import { useCalendarClock } from "@/hooks/useCalendarClock";
import MacroCatalystModal from "./MacroCatalystModal";

export default function MacroCatalysts() {
  const now = useCalendarClock();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data, error } = useQuery<MacroCalendar>({
    queryKey: ["macro-official-calendar"],
    queryFn: async () => {
      const response = await fetch("/api/macro/calendar");
      if (!response.ok) throw new Error("Calendario no disponible");
      return response.json();
    },
    staleTime: 15 * 60_000, refetchInterval: 15 * 60_000, refetchOnWindowFocus: "always", retry: 1,
  });
  const events = now ? nextCatalysts(data?.events || [], now.getTime()) : [];
  const selected: MacroEvent | null = events.find(e => e.id === selectedId) || null;
  return <section aria-label="Catalizadores Macro" className="border border-white/[0.06] rounded-xl bg-[#080b11]/70 p-3 sm:p-4 text-xs">
    <div className="flex items-center justify-between gap-2 mb-3">
      <h2 className="flex items-center gap-1.5 text-zinc-300 font-semibold"><Calendar className="w-3.5 h-3.5 text-sky-400" />Catalizadores Macro</h2>
      {data && <span className="text-[9px] text-zinc-500">{timeInZone(data.updatedAt)}</span>}
    </div>
    <div className="space-y-2">
      {events.map(event => <button key={event.id} onClick={() => setSelectedId(event.id)} className="w-full p-2.5 text-left rounded-lg border border-white/5 bg-white/[0.02] hover:bg-white/[0.05]">
        <div className="flex items-center justify-between gap-2"><span className="text-zinc-300">{event.name}</span><ChevronRight className="w-3 h-3 shrink-0 text-zinc-500" /></div>
        <p className="mt-1 text-sky-300 tabular-nums">{new Date(`${event.date}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short" })}
          {event.startsAt ? ` · ${timeInZone(event.startsAt)}` : ""}</p>
      </button>)}
      {!data && !error && <div aria-label="Cargando catalizadores" className="h-24 rounded-lg bg-white/[0.02] animate-pulse" />}
      {error && <p role="alert" className="text-zinc-500">Calendario no disponible</p>}
      {data?.unavailable.map(kind => <p key={kind} className="text-[10px] text-zinc-500">{kind}: no disponible</p>)}
      {data && now && !events.length && !data.unavailable.length && <p className="text-zinc-500">Sin próximos eventos</p>}
    </div>
    <MacroCatalystModal event={selected} onClose={() => setSelectedId(null)} />
  </section>;
}
