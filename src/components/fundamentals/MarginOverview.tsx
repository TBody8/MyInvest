"use client";

import { LineChart, Line, XAxis, YAxis, CartesianGrid, ResponsiveContainer, Legend } from "recharts";
import type { FundamentalHistoryPoint } from "@/types/fundamentals";

const metrics = [
  { key: "grossMargin", label: "Bruto", color: "#38bdf8" },
  { key: "operatingMargin", label: "Operativo", color: "#34d399" },
  { key: "netMargin", label: "Neto", color: "#a78bfa" },
] as const;

export default function MarginOverview({ history }: { history: FundamentalHistoryPoint[] }) {
  const latest = history.at(-1);
  return <section aria-label="Márgenes conjuntos" className="rounded-xl border border-white/10 p-4 space-y-3">
    <h2 className="text-sm font-semibold">De cada 100 de ventas</h2>
    <div className="grid grid-cols-3 gap-2">{metrics.map(m => <div key={m.key} className="rounded-lg border border-white/5 p-2 text-center">
      <span className="block text-[11px] text-zinc-400">{m.label}</span>
      <strong style={{ color: m.color }} className="text-base tabular-nums">{latest?.[m.key] != null ? latest[m.key]!.toLocaleString("es-ES", { maximumFractionDigits: 1 }) : "—"}</strong>
    </div>)}</div>
    <p className="text-[11px] text-zinc-500">Importes por cada 100 en la divisa de las cuentas · {latest?.period || "Sin período"}. Son niveles distintos de beneficio, no partes que deban sumarse.</p>
    {history.some(p => metrics.some(m => p[m.key] != null)) ? <div className="h-56 min-w-0" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={history} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#ffffff08" vertical={false} />
          <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#a1a1aa" }} />
          <YAxis width={42} tick={{ fontSize: 10, fill: "#a1a1aa" }} tickFormatter={v => `${v}%`} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          {metrics.map(m => <Line key={m.key} dataKey={m.key} name={m.label} stroke={m.color} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} isAnimationActive={false} />)}
        </LineChart>
      </ResponsiveContainer>
    </div> : <p className="text-xs text-zinc-500">Sin márgenes publicados suficientes.</p>}
    <details className="text-xs text-zinc-400">
      <summary className="cursor-pointer">Ver valores por período</summary>
      <div className="overflow-x-auto mt-2"><table className="w-full text-right text-[11px]">
        <thead><tr><th className="p-2 text-left">Período</th>{metrics.map(m => <th className="p-2" key={m.key}>{m.label}</th>)}</tr></thead>
        <tbody>{history.map(p => <tr key={p.date} className="border-t border-white/5"><th className="p-2 text-left font-normal">{p.period}</th>{metrics.map(m => <td className="p-2" key={m.key}>{p[m.key] != null ? `${p[m.key]!.toFixed(1)}%` : "—"}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  </section>;
}
