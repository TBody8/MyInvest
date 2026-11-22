"use client";

import { useQuery } from "@tanstack/react-query";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { managerChange, type OwnershipData } from "@/lib/institutionalOwnership";

const number = (value: number | null) => value === null ? "N/D" : value.toLocaleString("es-ES");
const percent = (value: number | null) => value === null ? "N/D" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;

export default function InstitutionalOwnership({ ticker }: { ticker: string }) {
  const { data, isPending, error, refetch } = useQuery<OwnershipData>({
    queryKey: ["company-ownership", ticker],
    queryFn: async () => {
      const res = await fetch(`/api/fundamentals/ownership?ticker=${encodeURIComponent(ticker)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Sin datos institucionales");
      return json;
    },
    staleTime: 60 * 60_000,
  });
  const history = data?.history || [];
  const latest = [...history].reverse().find(p => p.managers !== null);
  const previous = latest ? history.find(p => {
    const current = new Date(`${latest.date}T00:00:00Z`);
    const old = new Date(`${p.date}T00:00:00Z`);
    return (current.getUTCFullYear() - old.getUTCFullYear()) * 12 + current.getUTCMonth() - old.getUTCMonth() === 3;
  }) : undefined;
  const priorYear = latest ? history.find(p => Number(p.date.slice(0, 4)) === Number(latest.date.slice(0, 4)) - 1
    && p.date.slice(4) === latest.date.slice(4)) : undefined;
  const yoy = latest && priorYear && !latest.combined && !priorYear.combined && !latest.confidential && !priorYear.confidential
    && latest.managers !== null && priorYear.managers !== null && priorYear.managers > 0
    ? (latest.managers / priorYear.managers - 1) * 100 : null;
  return <section className="p-4 rounded-xl border border-white/10 space-y-3" aria-label="Propiedad institucional">
    <h2 className="text-sm font-semibold">{ticker} · Fondos y gestores institucionales</h2>
    <details className="text-xs text-zinc-400">
      <summary className="cursor-pointer text-zinc-200">Cómo interpretar estos datos</summary>
      <div className="mt-2 space-y-2 leading-relaxed">
        <p>No. of Funds es un recuento de fondos con posición declarada, no volumen comprado. Fondos registrados (N-PORT) y gestores 13F son universos distintos: no se suman.</p>
        <p>El 13F es una declaración trimestral de determinados grandes gestores ante la SEC. Puede publicarse hasta 45 días después del cierre; no revela las compras de hoy ni las posiciones cortas.</p>
      </div>
    </details>
    {isPending && <p className="text-xs text-zinc-400">Consultando histórico institucional…</p>}
    {error && <p role="alert" className="text-xs text-amber-300">{error.message} <button className="underline" onClick={() => refetch()}>Reintentar</button></p>}
    {data?.message && <p className="text-xs text-amber-200">{data.message}</p>}
    {data?.warnings.map(w => <p key={w} className="text-xs text-amber-200">{w}</p>)}
    {history.length > 0 && <>
      {latest && <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
        <div className="rounded bg-white/5 p-3">Gestores al {latest.date}<strong className="block mt-1 text-base">{number(latest.managers)}</strong></div>
        <div className="rounded bg-white/5 p-3">Cambio trimestral en gestores<strong className="block mt-1 text-base">{number(managerChange(latest, previous))}</strong></div>
        <div className="rounded bg-white/5 p-3">Cambio interanual en gestores<strong className="block mt-1 text-base">{percent(yoy)}</strong></div>
      </div>}
      <div className="h-56 w-full" data-testid="ownership-chart">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={history} margin={{ top: 10, right: 15, bottom: 5, left: 0 }}>
            <XAxis dataKey="date" tickFormatter={d => String(d).slice(0, 7)} minTickGap={30} fontSize={10} />
            <YAxis width={45} fontSize={10} allowDecimals={false} />
            <Tooltip /><Legend />
            <Line type="linear" dataKey="managers" name="Gestores 13F" stroke="#38bdf8" connectNulls={false} isAnimationActive={false} />
            <Line type="linear" dataKey="funds" name="Fondos N-PORT" stroke="#a78bfa" connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left whitespace-nowrap">
          <caption className="sr-only">Evolución trimestral de tenedores declarados</caption>
          <thead className="text-zinc-400"><tr>
            <th className="p-2">Cierre</th><th className="p-2">Fondos N-PORT</th><th className="p-2">Gestores 13F</th>
            <th className="p-2">Δ gestores</th><th className="p-2">Acciones 13F</th><th className="p-2">Δ acciones comparable</th><th className="p-2">Cobertura</th>
          </tr></thead>
          <tbody>{history.map((p, i) => <tr key={p.date} className="border-t border-white/10">
            <td className="p-2">{p.date}</td><td className="p-2">{number(p.funds)}</td><td className="p-2">{number(p.managers)}</td>
            <td className="p-2">{number(managerChange(p, history[i - 1]))}</td><td className="p-2">{number(p.shares)}</td>
            <td className="p-2">{percent(p.comparableSharesChangePct)}</td>
            <td className="p-2">{p.managers === null ? "Solo fondos" : p.combined ? "Mixto / incompleto" : p.confidential ? "Con posiciones confidenciales" : "Trimestre cerrado"}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-[11px] text-zinc-400">Se muestran cierres reales, sin inventar meses intermedios. El recuento de gestores incluye declarantes con opciones; las acciones agregadas excluyen opciones. Δ acciones compara solo gestores observados en ambos trimestres cuando el proveedor lo permite. Un cambio en tenedores no demuestra una compra o venta.</p>
    </>}
    {data?.signals && <div className="text-xs space-y-1">
      <p className="text-zinc-400">Indicadores del trimestre cerrado {data.signals.date}</p>
      <p>Participación institucional: {data.signals.institutionalPct === null ? "N/D" : `${data.signals.institutionalPct.toFixed(1)}%`}</p>
      <p>Concentración de los 10 mayores gestores: {data.signals.topTenSharePct === null ? "N/D" : `${data.signals.topTenSharePct.toFixed(1)}%`} de las acciones institucionales declaradas.</p>
    </div>}
    {data && <p className="text-[11px] text-zinc-500">{data.source} · Consultado {new Date(data.retrievedAt).toLocaleString("es-ES")}. La cobertura no es mundial ni incluye todos los inversores; las declaraciones pueden corregirse.</p>}
  </section>;
}
