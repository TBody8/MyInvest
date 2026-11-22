"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Legend, ResponsiveContainer, ReferenceLine } from "recharts";
import type { FundamentalHistoryPoint } from "@/types/fundamentals";

export default function CapexChart({ history, currency }: { history: FundamentalHistoryPoint[]; currency: string }) {
  const [view, setView] = useState<"amount" | "intensity" | "quality">("amount");
  const [pressedIndex, setPressedIndex] = useState<number | null>(null);
  const tooltipId = useId();
  const chartRef = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const focusIndex = useRef(0);
  const release = () => { pointer.current = null; setPressedIndex(null); };
  useEffect(() => {
    const hide = () => { pointer.current = null; setPressedIndex(null); };
    window.addEventListener("pointerup", hide);
    window.addEventListener("pointercancel", hide);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pointerup", hide);
      window.removeEventListener("pointercancel", hide);
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  const data = history.map(p => ({
    period: p.period,
    capex: p.capex ?? null,
    ocf: p.operatingCashFlow ?? null,
    fcf: p.freeCashFlow ?? null,
    profit: p.netIncome ?? null,
    intensity: p.capex != null && p.revenue != null && p.revenue > 0 ? p.capex / p.revenue * 100 : null,
  }));
  const keys = view === "intensity" ? ["intensity"] : view === "quality" ? ["profit", "ocf"] : ["ocf", "capex", "fcf"];
  const available = data.some(row => keys.some(key => row[key as keyof typeof row] != null));
  const format = (n: number) => view === "intensity"
    ? `${n.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`
    : `${n.toLocaleString("es-ES", { notation: "compact", maximumFractionDigits: 2 })} ${currency}`;
  const labels: Record<string, string> = { capex: "CapEx (desembolso)", ocf: "Flujo operativo", fcf: "Flujo libre", profit: "Beneficio neto", intensity: "CapEx / ingresos" };
  const selectAt = (clientX: number) => {
    const bounds = chartRef.current?.getBoundingClientRect();
    if (!bounds || !data.length) return;
    const index = Math.max(0, Math.min(data.length - 1,
      Math.floor((clientX - bounds.left - 66) / Math.max(1, bounds.width - 78) * data.length)));
    focusIndex.current = index;
    setPressedIndex(index);
  };
  const cells = data.map((_, index) => <Cell key={index} fillOpacity={pressedIndex === null || pressedIndex === index ? 1 : 0.65} />);
  const selected = pressedIndex === null ? null : data[pressedIndex];
  return <section aria-label="Evolución del CapEx y calidad del beneficio" className="rounded-xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
    <h2 className="text-sm font-semibold">Inversión y generación de efectivo</h2>
    <div role="group" aria-label="Métrica de inversión" className="flex flex-wrap gap-2">
      {([["amount", "Caja y CapEx"], ["intensity", "CapEx / ingresos"], ["quality", "Beneficio vs. caja"]] as const).map(([key, label]) =>
        <button key={key} aria-pressed={view === key} onClick={() => { release(); setView(key); }}
          className={`rounded-lg border px-3 py-1.5 text-xs ${view === key ? "border-sky-400/40 bg-sky-500/10 text-sky-200" : "border-white/10 text-zinc-400"}`}>{label}</button>)}
    </div>
    <p className="text-[11px] text-zinc-500">{view === "intensity" ? "Porcentaje de ingresos" : `Importes en ${currency} · Escala abreviada`}</p>
    {available ? <div ref={chartRef} className="h-64 w-full min-w-0 relative outline-none focus-visible:ring-1 focus-visible:ring-sky-400/30 rounded-lg select-none"
      tabIndex={0} role="group" aria-label="Gráfico de inversión. Mantén pulsado para ver valores; con teclado usa flechas y mantén Espacio."
      aria-describedby={selected ? tooltipId : undefined}
      style={{ touchAction: "pan-y" }}
      onContextMenu={e => e.preventDefault()}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        selectAt(e.clientX);
      }}
      onPointerMove={e => { if (pointer.current === e.pointerId) selectAt(e.clientX); }}
      onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release} onBlur={release}
      onKeyDown={e => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          focusIndex.current = Math.max(0, Math.min(data.length - 1, focusIndex.current + (e.key === "ArrowRight" ? 1 : -1)));
          if (pressedIndex !== null) setPressedIndex(focusIndex.current);
        }
        if (e.key === " " || e.key === "Enter") { e.preventDefault(); setPressedIndex(focusIndex.current); }
        if (e.key === "Escape") release();
      }}
      onKeyUp={e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); release(); } }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 12, left: 8, bottom: 6 }}>
          <CartesianGrid stroke="#ffffff0a" vertical={false} />
          <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#a1a1aa" }} minTickGap={18} />
          <YAxis tickFormatter={n => view === "intensity" ? `${n}%` : Number(n).toLocaleString("es-ES", { notation: "compact" })}
            tick={{ fontSize: 10, fill: "#a1a1aa" }} width={58} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <ReferenceLine y={0} stroke="#ffffff30" />
          {view === "intensity" && <Bar dataKey="intensity" name="CapEx / ingresos" fill="#fbbf24" radius={[3, 3, 0, 0]}>{cells}</Bar>}
          {view === "quality" && <Bar dataKey="profit" name="Beneficio neto" fill="#a78bfa" radius={[3, 3, 0, 0]}>{cells}</Bar>}
          {view === "amount" && <Bar dataKey="capex" name="CapEx (desembolso)" fill="#fbbf24" radius={[3, 3, 0, 0]}>{cells}</Bar>}
          {view !== "intensity" && <Bar dataKey="ocf" name="Flujo operativo" fill="#34d399" radius={[3, 3, 0, 0]}>{cells}</Bar>}
          {view === "amount" && <Bar dataKey="fcf" name="Flujo libre" fill="#38bdf8" radius={[3, 3, 0, 0]}>{cells}</Bar>}
        </BarChart>
      </ResponsiveContainer>
      {selected && <div id={tooltipId} role="tooltip" className="absolute top-2 right-2 max-w-[calc(100%-1rem)] pointer-events-none rounded-xl border border-white/10 bg-[#0c1322]/95 shadow-lg px-3 py-2 text-xs space-y-1">
        <p className="text-zinc-200 font-medium">{selected.period}</p>
        {keys.map(key => {
          const value = selected[key as keyof typeof selected];
          return <p key={key} className="text-zinc-300">{labels[key]}: <span className="text-white tabular-nums">{typeof value === "number" ? format(value) : "—"}</span></p>;
        })}
      </div>}
    </div> : <p className="text-xs text-zinc-400">Sin datos publicados suficientes para esta comparación.</p>}
    {available && <details className="text-xs">
      <summary className="cursor-pointer text-sky-200">Ver datos por período</summary>
      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left whitespace-nowrap">
          <caption className="sr-only">Datos del gráfico de inversión y caja</caption>
          <thead className="text-zinc-400"><tr><th className="p-2">Período</th>{keys.map(key =>
            <th key={key} className="p-2">{{ capex: "CapEx", ocf: "Flujo operativo", fcf: "Flujo libre", profit: "Beneficio neto", intensity: "CapEx / ingresos" }[key]}</th>)}</tr></thead>
          <tbody>{data.map((row, i) => <tr key={`${row.period}-${i}`} className="border-t border-white/10">
            <th className="p-2 font-normal">{row.period}</th>
            {keys.map(key => {
              const value = row[key as keyof typeof row];
              return <td key={key} className="p-2 tabular-nums">{typeof value === "number" ? format(value) : "—"}</td>;
            })}
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
    <p className="text-xs text-zinc-400 leading-relaxed">{view === "quality"
      ? "El flujo operativo mide efectivo antes de invertir en activos de capital. Puede diferir del beneficio por amortizaciones, cobros, pagos y otras partidas."
      : view === "intensity" ? "Proporción de ingresos dedicada al CapEx. Compárala con años anteriores y empresas de la misma industria, no con un umbral universal."
      : "CapEx se muestra como desembolso positivo. Flujo libre ≈ flujo operativo − CapEx; puede diferir por definiciones del proveedor. No incluye necesariamente adquisiciones ni toda la inversión en I+D."}</p>
  </section>;
}
