"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Trash2, Plus, ChevronDown, CalendarDays, RotateCcw } from "lucide-react";
import { formatEur } from "@/lib/utils";
import { allocationFields, newMoneyPlanId, targetAllocation, type MoneyPlan, type MoneyPlanEntry } from "@/lib/moneyPlan";

type MoneyField = "investCents" | "separateCashCents" | (typeof allocationFields)[number];
type GroupField = "longTotal" | "shortTotal";
type EditableField = MoneyField | GroupField;
type Form = { id?: string; date: string; note: string; longTotal: string; shortTotal: string } & Record<MoneyField, string>;
const fields: MoneyField[] = ["investCents", "separateCashCents", ...allocationFields];
const localDate = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const blank = (): Form => ({
  date: localDate(), note: "", investCents: "", separateCashCents: "",
  longTotal: "", shortTotal: "",
  reserveCents: "", shortSharesCents: "", shortCashCents: "", floorCents: "", convictionCents: "",
});
const cents = (raw: string): number | null => {
  const value = raw.trim().replace(",", ".");
  if (!value) return 0;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return result <= 1_000_000_000 ? result : null;
};
const euros = (value: number) => (value / 100).toFixed(2);
const split = (total: number, first: number, second: number, defaultFirstShare: number): [number, number] => {
  const firstShare = first + second > 0 ? first / (first + second) : defaultFirstShare;
  const firstCents = Math.round(total * firstShare);
  return [firstCents, total - firstCents];
};
const inputClass = "w-full rounded-lg border border-white/10 bg-[#080b11] px-3 py-2.5 text-zinc-100 tabular-nums outline-none focus:border-sky-400/70";

const categories = [
  { key: "reserve", title: "Reserva · Interest on Cash", pct: 20, color: "bg-sky-400" },
  { key: "short", title: "Corto plazo · acciones o Cash", pct: 16, color: "bg-amber-400" },
  { key: "floor", title: "Largo plazo · Suelo", pct: 38.4, color: "bg-emerald-400" },
  { key: "conviction", title: "Largo plazo · Convicción", pct: 25.6, color: "bg-rose-400" },
] as const;

export default function MoneyPlanView({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const { data: plan, isPending, error, refetch } = useQuery<MoneyPlan>({
    queryKey: ["money-plan"],
    queryFn: async () => {
      const res = await fetch("/api/money-plan", { cache: "no-store" });
      if (!res.ok) throw new Error("No se pudo cargar el plan.");
      return res.json();
    },
  });
  const [form, setForm] = useState<Form>(blank);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [comparisonView, setComparisonView] = useState<"actual" | "target">("actual");
  const entries = plan?.entries ?? [];
  const sum = (field: MoneyField) => entries.reduce((total, entry) => total + entry[field], 0);
  const invest = sum("investCents");
  const separate = sum("separateCashCents");
  const actual = {
    reserve: sum("reserveCents"),
    short: sum("shortSharesCents") + sum("shortCashCents"),
    floor: sum("floorCents"),
    conviction: sum("convictionCents"),
  };
  const target = targetAllocation(invest);
  const goals = {
    reserve: target.reserveCents,
    short: target.shortCashCents,
    floor: target.floorCents,
    conviction: target.convictionCents,
  };
  const parsed = Object.fromEntries(fields.map(field => [field, cents(form[field])])) as Record<MoneyField, number | null>;
  const longTotal = cents(form.longTotal);
  const shortTotal = cents(form.shortTotal);
  const investment = parsed.investCents ?? 0;
  const reserve = parsed.reserveCents ?? 0;
  const available = investment - reserve;
  const allocationError = fields.some(field => parsed[field] == null) || longTotal == null || shortTotal == null
    ? "Introduce importes válidos (máximo dos decimales)."
    : reserve > investment
      ? `La reserva supera los ${formatEur(investment / 100)} disponibles.`
      : longTotal > available
        ? `El total de largo plazo supera los ${formatEur(available / 100)} disponibles tras la reserva.`
        : shortTotal > available
          ? `El total de corto plazo supera los ${formatEur(available / 100)} disponibles tras la reserva.`
          : parsed.floorCents! > longTotal || parsed.convictionCents! > longTotal
            ? `El importe supera el total de largo plazo (${formatEur(longTotal / 100)}).`
            : parsed.shortSharesCents! > shortTotal || parsed.shortCashCents! > shortTotal
              ? `El importe supera el total de corto plazo (${formatEur(shortTotal / 100)}).`
              : parsed.floorCents! + parsed.convictionCents! !== longTotal
                ? "Suelo y Convicción deben sumar el total de largo plazo."
                : parsed.shortSharesCents! + parsed.shortCashCents! !== shortTotal
                  ? "Acciones e Interest on Cash deben sumar el total de corto plazo."
                  : longTotal + shortTotal !== available
                    ? "Largo y corto plazo deben sumar el importe disponible tras la reserva."
                    : null;
  const valid = fields.every(field => parsed[field] != null)
    && longTotal != null && shortTotal != null && !allocationError
    && (parsed.investCents! + parsed.separateCashCents! > 0)
    && longTotal === parsed.floorCents! + parsed.convictionCents!
    && shortTotal === parsed.shortSharesCents! + parsed.shortCashCents!
    && longTotal + shortTotal + parsed.reserveCents! === parsed.investCents
    && allocationFields.reduce((total, field) => total + (parsed[field] ?? 0), 0) === parsed.investCents;
  const difference = parsed.investCents != null
    ? parsed.investCents - allocationFields.reduce((total, field) => total + (parsed[field] ?? 0), 0) : null;

  const setAmount = (field: EditableField, value: string) => {
    const next = { ...form, [field]: value };
    const amount = cents(value);
    const investment = cents(form.investCents) ?? 0;
    const reserve = cents(form.reserveCents) ?? 0;
    const currentLong = (cents(form.floorCents) ?? 0) + (cents(form.convictionCents) ?? 0);
    const currentShort = (cents(form.shortSharesCents) ?? 0) + (cents(form.shortCashCents) ?? 0);
    const setLong = (total: number) => {
      next.longTotal = euros(total);
      const [floor, conviction] = split(total, cents(form.floorCents) ?? 0, cents(form.convictionCents) ?? 0, 0.6);
      next.floorCents = euros(floor);
      next.convictionCents = euros(conviction);
    };
    const setShort = (total: number) => {
      next.shortTotal = euros(total);
      const [shares, cash] = split(total, cents(form.shortSharesCents) ?? 0, cents(form.shortCashCents) ?? 0, 0);
      next.shortSharesCents = euros(shares);
      next.shortCashCents = euros(cash);
    };
    if (amount != null) {
      if (field === "investCents") {
        const suggested = targetAllocation(amount);
        for (const allocation of allocationFields) next[allocation] = euros(suggested[allocation]);
        next.longTotal = euros(suggested.floorCents + suggested.convictionCents);
        next.shortTotal = euros(suggested.shortSharesCents + suggested.shortCashCents);
      } else if (field === "longTotal" || field === "shortTotal") {
        const available = investment - reserve;
        if (amount <= available && available >= 0 && field === "longTotal") {
          setLong(amount);
          setShort(available - amount);
          next.longTotal = value;
        } else if (amount <= available && available >= 0) {
          setShort(amount);
          setLong(available - amount);
          next.shortTotal = value;
        }
      } else if (field === "floorCents" || field === "convictionCents") {
        const total = cents(form.longTotal);
        if (total != null && amount <= total) {
          next[field === "floorCents" ? "convictionCents" : "floorCents"] = euros(total - amount);
        }
      } else if (field === "shortSharesCents" || field === "shortCashCents") {
        const total = cents(form.shortTotal);
        if (total != null && amount <= total) {
          next[field === "shortSharesCents" ? "shortCashCents" : "shortSharesCents"] = euros(total - amount);
        }
      } else if (field === "reserveCents") {
        if (amount <= investment) {
          const available = investment - amount;
          const [long, short] = split(available, currentLong, currentShort, 0.8);
          setLong(long);
          setShort(short);
        }
      }
    }
    setForm(next);
    setMessage(null);
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!plan || !valid || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const id = form.id ?? newMoneyPlanId();
      if (!form.id) setForm(current => ({ ...current, id }));
      const entry = { id, date: form.date, note: form.note,
        ...Object.fromEntries(fields.map(field => [field, parsed[field]])) };
      const res = await fetch("/api/money-plan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: plan.version, entry }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "No se pudo guardar.");
      queryClient.setQueryData(["money-plan"], result);
      setForm(blank());
      setShowForm(false);
      setMessage("Registro guardado.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally { setBusy(false); }
  };

  const remove = async (entry: MoneyPlanEntry) => {
    if (!plan || busy || !window.confirm(`¿Eliminar el registro del ${entry.date}?`)) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/money-plan", {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: plan.version, id: entry.id }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "No se pudo eliminar.");
      queryClient.setQueryData(["money-plan"], result);
      if (form.id === entry.id) setForm(blank());
      setMessage("Registro eliminado.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "No se pudo eliminar.");
    } finally { setBusy(false); }
  };

  const edit = (entry: MoneyPlanEntry) => {
    setForm({
      id: entry.id, date: entry.date, note: entry.note,
      longTotal: euros(entry.floorCents + entry.convictionCents),
      shortTotal: euros(entry.shortSharesCents + entry.shortCashCents),
      ...Object.fromEntries(fields.map(field => [field, euros(entry[field])])) as Record<MoneyField, string>,
    });
    setMessage(null);
    setShowNote(Boolean(entry.note));
    setShowForm(true);
    requestAnimationFrame(() => document.getElementById("money-plan-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const sortedEntries = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  return <div className="mx-auto max-w-3xl space-y-4 pb-10 text-zinc-100">
    <div className="flex items-start gap-3 border-b border-white/10 pb-3">
      <button type="button" onClick={onBack} aria-label="Volver a Mi Cartera"
        className="rounded-lg border border-white/10 p-2 text-zinc-400 hover:text-white focus-visible:outline focus-visible:outline-sky-400">
        <ArrowLeft size={18} />
      </button>
      <div>
        <p className="text-[11px] uppercase tracking-[0.2em] text-sky-400">Organización personal</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Plan de dinero</h1>
        <p className="mt-1 text-xs text-zinc-400">Objetivo frente a aportaciones registradas · no modifica los brókers.</p>
      </div>
    </div>

    {isPending && <p role="status" className="text-sm text-zinc-400">Cargando plan…</p>}
    {error && <div role="alert" className="text-sm text-rose-300">No se pudo cargar el plan. <button type="button" onClick={() => refetch()} className="underline">Reintentar</button></div>}
    {plan && <>
      <section className="rounded-xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4" aria-label="Reparto acumulado">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Dinero para invertir</h2>
            <span className="font-mono text-lg font-semibold tabular-nums">{formatEur(invest / 100)}</span>
          </div>
          <div className="flex rounded-lg border border-white/10 p-0.5 text-xs" role="group" aria-label="Vista del reparto">
            {(["actual", "target"] as const).map(mode => <button type="button" key={mode}
              aria-pressed={comparisonView === mode} onClick={() => setComparisonView(mode)}
              className={`rounded-md px-2.5 py-1.5 ${comparisonView === mode ? "bg-white/10 text-white" : "text-zinc-400 hover:text-white"}`}>
              {mode === "actual" ? "Real" : "Objetivo"}
            </button>)}
          </div>
        </div>
        {entries.length ? <>
          <div className="relative mt-3 h-3 overflow-hidden rounded-full bg-white/5" role="img" aria-label={`Distribución ${comparisonView === "actual" ? "real" : "objetivo"} del dinero para invertir`}>
            {(() => {
              let cumulative = 0;
              const layers = categories.map((category, idx) => {
                const ratio = invest
                  ? (comparisonView === "actual" ? actual[category.key] : goals[category.key]) / invest
                  : 0;
                cumulative = Math.min(1, cumulative + ratio);
                return { key: category.key, color: category.color, scale: cumulative, zIndex: categories.length - idx };
              });
              return layers.map((layer) => (
                <div
                  key={layer.key}
                  className={`absolute inset-0 origin-left transition-transform duration-300 ${layer.color}`}
                  style={{ transform: `scaleX(${layer.scale})`, zIndex: layer.zIndex }}
                />
              ));
            })()}
          </div>
          <div className="mt-2 divide-y divide-white/[0.05]">
            {categories.map(category => {
              const amount = comparisonView === "actual" ? actual[category.key] : goals[category.key];
              const pct = invest ? amount / invest * 100 : 0;
              const delta = actual[category.key] - goals[category.key];
              return <div key={category.key} className="flex flex-wrap items-center justify-between gap-x-2 py-2 text-[11px] sm:text-xs">
                <span className="flex min-w-0 items-center gap-2 text-zinc-300"><span className={`h-2 w-2 shrink-0 rounded-full ${category.color}`} />{category.title}</span>
                <span className="whitespace-nowrap font-mono tabular-nums">{formatEur(amount / 100)} · {pct.toFixed(1)} %</span>
                {comparisonView === "actual" && delta !== 0 && <span className="w-full text-right text-[10px] text-zinc-500">
                  {formatEur(delta / 100, true)} frente al objetivo
                </span>}
              </div>;
            })}
          </div>
          <p className="border-t border-white/10 pt-2 text-[11px] text-zinc-400">
            Corto: {formatEur(sum("shortSharesCents") / 100)} en acciones · {formatEur(sum("shortCashCents") / 100)} en Cash
          </p>
        </> : <p className="mt-3 text-xs text-zinc-400">Todavía no hay aportaciones registradas.</p>}
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-xs">
          <span className="text-zinc-400">Interest on Cash separado <span className="block text-[10px] text-zinc-500">Fuera del reparto anterior</span></span>
          <strong className="font-mono text-base tabular-nums">{formatEur(separate / 100)}</strong>
        </div>
        <p className="mt-2 text-[10px] text-zinc-500 text-balance leading-relaxed">
          Objetivo sobre esta bolsa: <span className="whitespace-nowrap">20 % reserva</span> · <span className="whitespace-nowrap">16 % corto</span> · <span className="whitespace-nowrap">38,4 % suelo</span> · <span className="whitespace-nowrap">25,6 % convicción.</span>
        </p>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => { setForm(blank()); setShowNote(false); setShowForm(current => !current); setMessage(null); }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400 px-3 py-2 text-xs font-semibold text-[#080b11] hover:bg-sky-300">
          <Plus size={14} />{showForm ? "Cerrar formulario" : "Añadir aportación"}
        </button>
        <button type="button" onClick={() => setShowHistory(current => !current)}
          aria-expanded={showHistory}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5">
          Historial ({entries.length}) <ChevronDown size={14} className={`transition-transform duration-200 ${showHistory ? "rotate-180" : ""}`} />
        </button>
        {!showForm && message && <span role="status" className="text-xs text-zinc-400">{message}</span>}
      </div>

      {showForm && <section id="money-plan-form" className="scroll-mt-24 rounded-xl border border-white/10 bg-[#0e131f] p-4 sm:p-6">
        <form onSubmit={save} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{form.id ? "Editar registro" : "Registrar aportación"}</h2>
            <details className="relative text-xs text-zinc-300">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-2 hover:bg-white/5 focus-visible:outline focus-visible:outline-sky-400 [&::-webkit-details-marker]:hidden"
                aria-label={`Cambiar fecha: ${form.date}`}>
                <CalendarDays size={15} aria-hidden="true" className="text-sky-300" />
                <span className="tabular-nums">{form.date.split("-").reverse().join("/")}</span>
              </summary>
              <div className="absolute right-0 top-full z-10 w-48 rounded-lg border border-white/10 bg-[#131a27] p-3 shadow-xl">
                <label className="text-xs text-zinc-300">Fecha
                  <input className={`${inputClass} mt-1 text-sm`} type="date" required value={form.date} max={localDate()}
                    onChange={e => setForm(current => ({ ...current, date: e.target.value }))} />
                </label>
              </div>
            </details>
          </div>
          <p className="text-xs text-zinc-400">Cambiar un importe ajusta el complementario dentro de su grupo. Los saldos se registran manualmente.</p>
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <div data-testid="money-invest" className="min-w-0 rounded-xl border border-slate-300/10 bg-slate-400/[0.065] p-2.5 sm:p-3">
              <MoneyInput label="Para invertir · €" value={form.investCents} onChange={value => setAmount("investCents", value)} />
            </div>
            <div data-testid="money-separate" className="min-w-0 rounded-xl border border-rose-300/10 bg-rose-400/[0.055] p-2.5 sm:p-3">
              <MoneyInput label="Cash separado · €" value={form.separateCashCents} onChange={value => setAmount("separateCashCents", value)} />
            </div>
          </div>
          <div>
            <button type="button" aria-expanded={showNote} aria-controls="money-plan-note"
              onClick={() => setShowNote(current => !current)}
              className="inline-flex items-center gap-1.5 rounded-md py-1 text-xs text-zinc-400 hover:text-zinc-100 focus-visible:outline focus-visible:outline-sky-400">
              <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-200 ${showNote ? "rotate-180" : ""}`} />
              Nota opcional{!showNote && form.note ? " · Añadida" : ""}
            </button>
            {showNote && <div id="money-plan-note" className="mt-2">
              <label className="text-xs text-zinc-300">Nota (opcional)
                <input className={`${inputClass} mt-1 text-sm`} type="text" maxLength={120} placeholder="Ej. aportación de noviembre" value={form.note}
                  onChange={e => setForm(current => ({ ...current, note: e.target.value }))} />
              </label>
            </div>}
          </div>
          <div className="space-y-2.5 border-t border-white/10 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium">Reparto para invertir</h3>
              <button type="button" aria-label="Restablecer reparto objetivo" title="Restablecer reparto objetivo" onClick={() => {
                const amount = cents(form.investCents);
                if (amount == null) return;
                const suggested = targetAllocation(amount);
                setForm(current => ({
                  ...current,
                  ...Object.fromEntries(allocationFields.map(field => [field, euros(suggested[field])])) as Record<(typeof allocationFields)[number], string>,
                  longTotal: euros(suggested.floorCents + suggested.convictionCents),
                  shortTotal: euros(suggested.shortSharesCents + suggested.shortCashCents),
                }));
              }} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sky-300 hover:bg-white/5 hover:text-sky-200 focus-visible:outline focus-visible:outline-sky-400">
                <RotateCcw size={16} aria-hidden="true" />
              </button>
            </div>
            <section data-testid="money-long" aria-label="Largo plazo"
              className="space-y-3 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.07] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-semibold text-emerald-200">Largo plazo</h4>
                <span className="font-mono text-xs text-emerald-200">{parsed.investCents ? ((longTotal ?? 0) / parsed.investCents * 100).toFixed(1) : "0.0"} % de la aportación</span>
              </div>
              <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/[0.09] p-3">
                <MoneyInput label="Total largo plazo · €" value={form.longTotal} onChange={value => setAmount("longTotal", value)} emphasis="emerald" />
              </div>
              <div className="grid gap-3 border-t border-emerald-400/15 pt-3 sm:grid-cols-2">
                <MoneyInput label="Suelo" value={form.floorCents} onChange={value => setAmount("floorCents", value)} />
                <MoneyInput label="Convicción" value={form.convictionCents} onChange={value => setAmount("convictionCents", value)} />
              </div>
              <GroupBar first={parsed.floorCents ?? 0} total={longTotal ?? 0} firstColor="bg-emerald-400" secondColor="bg-teal-700"
                label="Suelo y Convicción" />
            </section>
            <section data-testid="money-short" aria-label="Corto plazo"
              className="space-y-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.07] p-3.5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-semibold text-amber-200">Corto plazo</h4>
                <span className="font-mono text-xs text-amber-200">{parsed.investCents ? ((shortTotal ?? 0) / parsed.investCents * 100).toFixed(1) : "0.0"} % de la aportación</span>
              </div>
              <div className="rounded-lg border border-amber-400/30 bg-amber-400/[0.09] p-3">
                <MoneyInput label="Total corto plazo · €" value={form.shortTotal} onChange={value => setAmount("shortTotal", value)} emphasis="amber" />
              </div>
              <div className="grid gap-3 border-t border-amber-400/15 pt-3 sm:grid-cols-2">
                <MoneyInput label="Acciones" value={form.shortSharesCents} onChange={value => setAmount("shortSharesCents", value)} />
                <MoneyInput label="Interest on Cash" value={form.shortCashCents} onChange={value => setAmount("shortCashCents", value)} />
              </div>
              <GroupBar first={parsed.shortSharesCents ?? 0} total={shortTotal ?? 0} firstColor="bg-amber-400" secondColor="bg-orange-700"
                label="Acciones e Interest on Cash" />
            </section>
            <section data-testid="money-reserve" aria-label="Reserva"
              className="rounded-xl border border-sky-400/20 bg-sky-400/[0.07] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-semibold text-sky-200">Reserva</h4>
                <span className="font-mono text-xs text-sky-200">{parsed.investCents ? ((parsed.reserveCents ?? 0) / parsed.investCents * 100).toFixed(1) : "0.0"} % de la aportación</span>
              </div>
              <MoneyInput label="Interest on Cash" value={form.reserveCents} onChange={value => setAmount("reserveCents", value)} />
            </section>
            {allocationError && <p role="alert" className="text-xs text-rose-300">{allocationError}</p>}
            {!allocationError && <p role="status" className={`text-xs ${difference === 0 && parsed.investCents ? "text-emerald-400" : "text-zinc-400"}`}>
              {difference == null ? "Revisa los importes." : difference === 0
                ? parsed.investCents ? "Reparto completo." : "Introduce una aportación para empezar."
                : `Pendiente de repartir: ${formatEur(difference / 100, true)}`}
            </p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={!valid || busy} className="rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-[#080b11] hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-40">
              {busy ? "Guardando…" : form.id ? "Guardar cambios" : "Guardar aportación"}
            </button>
            {form.id && <button type="button" onClick={() => setForm(blank())} className="rounded-lg border border-white/10 px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/5">Cancelar edición</button>}
          </div>
          {message && <p role="status" className="text-xs text-zinc-300">{message}</p>}
        </form>
      </section>}

      {showHistory && <section aria-label="Historial de aportaciones" className="space-y-2">
        <h2 className="text-sm font-semibold">Aportaciones registradas</h2>
        {entries.length === 0 ? <p className="text-sm text-zinc-500">Sin registros.</p> :
          (showAllHistory ? sortedEntries : sortedEntries.slice(0, 3)).map(entry =>
            <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.02] p-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{entry.date}{entry.note ? ` · ${entry.note}` : ""}</p>
                <p className="mt-1 text-xs text-zinc-400">Para invertir {formatEur(entry.investCents / 100)} · Cash separado {formatEur(entry.separateCashCents / 100)}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => edit(entry)} aria-label={`Editar aportación del ${entry.date}`} className="rounded-md border border-white/10 p-2 text-zinc-400 hover:text-white"><Pencil size={15} /></button>
                <button type="button" disabled={busy} onClick={() => remove(entry)} aria-label={`Eliminar aportación del ${entry.date}`} className="rounded-md border border-white/10 p-2 text-zinc-400 hover:text-rose-300"><Trash2 size={15} /></button>
              </div>
            </div>)}
        {entries.length > 3 && <button type="button" onClick={() => setShowAllHistory(current => !current)}
          className="text-xs text-sky-300 hover:underline">{showAllHistory ? "Mostrar menos" : `Ver todos (${entries.length})`}</button>}
      </section>}
    </>}
  </div>;
}

function MoneyInput({ label, value, onChange, emphasis }: {
  label: string; value: string; onChange: (value: string) => void; emphasis?: "emerald" | "amber";
}) {
  return <label className={`block text-xs ${emphasis ? "font-semibold text-zinc-100" : "text-zinc-300"}`}>{label}
    <input className={`${inputClass} mt-1 ${emphasis === "emerald"
      ? "border-emerald-400/40 text-lg font-semibold focus:border-emerald-400"
      : emphasis === "amber"
        ? "border-amber-400/40 text-lg font-semibold focus:border-amber-400"
        : "text-sm"}`} inputMode="decimal" type="text" placeholder="0,00" value={value}
      onChange={event => onChange(event.target.value)} />
  </label>;
}

function GroupBar({ first, total, firstColor, secondColor, label }: {
  first: number; total: number; firstColor: string; secondColor: string; label: string;
}) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, first / total)) : 0;
  const percentage = ratio * 100;
  return <div role="img" aria-label={`Distribución de ${label}: ${percentage.toFixed(1)} % en la primera categoría`}
    className="relative h-1.5 overflow-hidden rounded-full bg-white/10">
    <span className={`absolute inset-0 origin-left transition-transform duration-300 ${secondColor}`} style={{ transform: `scaleX(${total > 0 ? 1 : 0})` }} />
    <span className={`absolute inset-0 origin-left transition-transform duration-300 ${firstColor}`} style={{ transform: `scaleX(${ratio})` }} />
  </div>;
}
