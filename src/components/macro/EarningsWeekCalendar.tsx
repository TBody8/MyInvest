"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { currentWeek, dateInZone, timeInZone, CALENDAR_ZONE } from "@/lib/calendarTime";
import type { EarningsCall, EarningsWeek } from "@/lib/earningsCalendar";
import { useCalendarClock } from "@/hooks/useCalendarClock";

function CompanyChip({ event }: { event: EarningsCall }) {
  const [failed, setFailed] = useState(false);
  // A bare Canadian/European ticker can identify a different US company at
  // the logo provider. Prefer an initial over silently showing the wrong logo.
  const hasLogoIdentity = event.ticker.includes(".")
    || ["NASDAQ", "NYSE", "AMEX", "NYSEAMERICAN", "NYSEARCA", "OTC"].includes(event.exchange.toUpperCase());
  return <div title={`${event.name} · ${timeInZone(event.startsAt)}`} className="min-w-0 flex items-center gap-1.5 rounded-md border border-sky-400/10 bg-sky-400/[0.06] px-1.5 py-1.5">
    {failed || !hasLogoIdentity ? <span className="w-5 h-5 shrink-0 rounded bg-white/5 grid place-items-center text-[9px] text-sky-300">{event.name.slice(0, 1)}</span> :
      <img src={`/api/company-logo?ticker=${encodeURIComponent(event.ticker)}&exchange=${encodeURIComponent(event.exchange)}&initial=${encodeURIComponent(event.name.slice(0, 1))}`} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={() => setFailed(true)} className="w-5 h-5 shrink-0 rounded object-contain" />}
    <span className="min-w-0 line-clamp-2 text-[11px] leading-snug text-zinc-200">{event.name}{event.fiscalPeriod && <small className="block text-[9px] text-zinc-500">{event.fiscalPeriod}</small>}</span>
  </div>;
}

export default function EarningsWeekCalendar() {
  const now = useCalendarClock();
  const days = now ? currentWeek(now) : [];
  const today = now ? dateInZone(now) : "";
  const [selectedDay, setSelectedDay] = useState("");
  useEffect(() => { setSelectedDay(today); }, [today]);
  const { data, isPending, error } = useQuery<EarningsWeek>({
    queryKey: ["earnings-week-v2", days[0]],
    enabled: !!now,
    queryFn: async () => {
      const response = await fetch("/api/macro/earnings");
      if (!response.ok) throw new Error("Calendario no disponible");
      return response.json();
    },
    staleTime: 5 * 60_000, refetchInterval: 15 * 60_000, refetchOnWindowFocus: "always", retry: 1,
  });
  const monday = days[0];
  const { events, times, groups, dayCounts } = useMemo(() => {
    const week = monday ? Array.from({ length: 7 }, (_, i) => {
      const value = new Date(`${monday}T12:00:00Z`);
      value.setUTCDate(value.getUTCDate() + i);
      return value.toISOString().slice(0, 10);
    }) : [];
    const events = (data?.events || []).filter(event => week.includes(dateInZone(event.startsAt)));
    const groups = new Map<string, EarningsCall[]>();
    const dayCounts = new Map<string, number>();
    const allTimes = new Set<string>();
    for (const event of events) {
      const day = dateInZone(event.startsAt);
      const time = timeInZone(event.startsAt);
      const key = `${day}:${time}`;
      groups.set(key, [...(groups.get(key) || []), event]);
      dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
      allTimes.add(time);
    }
    return { events, groups, dayCounts, times: [...allTimes].sort() };
  }, [data, monday]);
  const group = (day: string, time: string) => groups.get(`${day}:${time}`) || [];
  const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("es-ES", { timeZone: CALENDAR_ZONE, weekday: "short", day: "numeric" });
  const selected = days.includes(selectedDay) ? selectedDay : today;

  return <section aria-label="Earnings calls de esta semana" className="min-w-0 rounded-xl border border-white/[0.06] bg-[#080b11]/70 overflow-hidden">
    <header className="flex items-center justify-between flex-wrap gap-2 px-3 sm:px-4 py-3 border-b border-white/[0.06]">
      <h2 className="flex items-center gap-2 text-xs font-semibold"><CalendarDays className="w-4 h-4 text-sky-400" />Earnings calls</h2>
      <div className="flex items-center gap-3 text-[10px] text-zinc-500">
        {days.length > 0 && <span>{days[0].slice(8)}/{days[0].slice(5, 7)} – {days[6].slice(8)}/{days[6].slice(5, 7)}</span>}
        {data && <span title={`Actualizado ${data.updatedAt} · ${CALENDAR_ZONE}`}>Actualizado: {timeInZone(data.updatedAt)}</span>}
      </div>
    </header>
    {(isPending || !now) ? <div aria-label="Cargando calendario" className="h-40 animate-pulse bg-white/[0.02]" /> : error ?
      <p role="alert" className="p-4 text-xs text-zinc-500">Calendario no disponible</p> : <>
      {/* Desktop: exact start-time rows shared across all seven days. Busy
          slots grow, never overlap; scrolling stays inside the weekly panel. */}
      <div tabIndex={0} className="hidden md:block max-h-[420px] overflow-y-auto overscroll-contain outline-none focus-visible:ring-1 focus-visible:ring-sky-400/30" aria-label={`Semana completa · ${CALENDAR_ZONE}`}>
        <div className="sticky top-0 z-10 grid bg-[#0b1019] border-b border-white/[0.08]" style={{ gridTemplateColumns: "44px repeat(7, minmax(0, 1fr))" }}>
          <span />
          {days.map(day => <div key={day} className={`py-2 text-center text-[11px] border-l border-white/5 ${day === today ? "text-sky-300" : "text-zinc-400"}`}>{shortDay(day)}</div>)}
        </div>
        {times.map(time => <div key={time} className="grid border-b border-white/5" style={{ gridTemplateColumns: "44px repeat(7, minmax(0, 1fr))" }}>
          <time className="text-[10px] text-zinc-500 text-center pt-3 tabular-nums">{time}</time>
          {days.map(day => <div key={day} className={`min-w-0 p-1 space-y-1 border-l border-white/5 ${day === today ? "bg-sky-400/[0.015]" : ""}`}>
            {group(day, time).map(event => <CompanyChip key={event.id} event={event} />)}
          </div>)}
        </div>)}
        {!events.length && <p className="p-4 text-xs text-zinc-500">—</p>}
      </div>
      {/* Mobile: seven compact day buttons, one readable timed agenda. */}
      <div className="md:hidden">
        <div role="tablist" aria-label="Día de la semana" className="grid grid-cols-7 gap-1 p-2 border-b border-white/5">
          {days.map(day => <button key={day} role="tab" aria-selected={selected === day} aria-controls={`calls-${day}`} id={`day-${day}`}
            tabIndex={selected === day ? 0 : -1}
            onKeyDown={e => {
              const index = days.indexOf(day);
              const next = e.key === "ArrowRight" ? (index + 1) % 7 : e.key === "ArrowLeft" ? (index + 6) % 7
                : e.key === "Home" ? 0 : e.key === "End" ? 6 : -1;
              if (next < 0) return;
              e.preventDefault();
              setSelectedDay(days[next]);
              e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
            }}
            onClick={() => setSelectedDay(day)} className={`min-w-0 py-2 rounded-lg text-[10px] ${selected === day ? "bg-sky-400/10 text-sky-300" : "text-zinc-500 hover:bg-white/5"}`}>
            <span className="block">{shortDay(day).split(" ")[0]}</span><span className="block mt-1 font-semibold tabular-nums">{day.slice(8)}</span>
          </button>)}
        </div>
        <div role="tabpanel" id={`calls-${selected}`} aria-labelledby={`day-${selected}`} className="max-h-[360px] overflow-y-auto overscroll-contain p-2">
          {times.filter(time => group(selected, time).length > 0).map(time => <div key={time} className="grid grid-cols-[42px_minmax(0,1fr)] gap-2 py-1">
            <time className="text-[11px] text-zinc-500 pt-2 tabular-nums">{time}</time>
            <div className="min-w-0 space-y-1">{group(selected, time).map(event => <CompanyChip key={event.id} event={event} />)}</div>
          </div>)}
          {!dayCounts.get(selected) && <p className="p-3 text-xs text-zinc-500">—</p>}
        </div>
      </div>
    </>}
  </section>;
}
