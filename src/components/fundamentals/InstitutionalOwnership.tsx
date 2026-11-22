"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { Building2, Award, ChevronDown, ChevronUp, ShieldCheck, TrendingUp, TrendingDown } from "lucide-react";
import { managerChange, type OwnershipData } from "@/lib/institutionalOwnership";

const number = (value: number | null | undefined) =>
  value === null || value === undefined ? "N/D" : value.toLocaleString("es-ES");

const percent = (value: number | null | undefined) =>
  value === null || value === undefined ? "N/D" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;

const formatUsd = (val: number) => {
  if (Math.abs(val) >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(1)}k`;
  return `$${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
};

export default function InstitutionalOwnership({ ticker }: { ticker: string }) {
  const [showMutualFunds, setShowMutualFunds] = useState(false);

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
  const signals = data?.signals;
  const topHolders = data?.topHolders || [];
  const superinvestors = data?.superinvestors || [];
  const mutualFunds = data?.mutualFunds || [];

  const latest = [...history].reverse().find((p) => p.managers !== null);
  const previous = latest
    ? history.find((p) => {
        const current = new Date(`${latest.date}T00:00:00Z`);
        const old = new Date(`${p.date}T00:00:00Z`);
        return (
          (current.getUTCFullYear() - old.getUTCFullYear()) * 12 +
            current.getUTCMonth() -
            old.getUTCMonth() ===
          3
        );
      })
    : undefined;

  const priorYear = latest
    ? history.find(
        (p) =>
          Number(p.date.slice(0, 4)) === Number(latest.date.slice(0, 4)) - 1 &&
          p.date.slice(4) === latest.date.slice(4)
      )
    : undefined;

  const yoy =
    latest &&
    priorYear &&
    !latest.combined &&
    !priorYear.combined &&
    !latest.confidential &&
    !priorYear.confidential &&
    latest.managers !== null &&
    priorYear.managers !== null &&
    priorYear.managers > 0
      ? (latest.managers / priorYear.managers - 1) * 100
      : null;

  return (
    <section
      className="p-3 sm:p-4 rounded-2xl bg-[#080b11]/90 border border-white/10 space-y-3 font-mono text-xs"
      aria-label="Propiedad institucional"
    >
      {/* Cabecera */}
      <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-white/[0.06]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-sky-400 shrink-0">
            <Building2 className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-semibold text-white">
              {ticker} · Fondos y Propiedad Institucional (SEC 13F)
            </h3>
            <span className="text-[10px] text-zinc-500 font-sans">
              Tenencia de grandes fondos, superinversores y capital profesional
            </span>
          </div>
        </div>

        {signals?.date && (
          <span className="px-2 py-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[10px] text-zinc-400">
            Cierre: {signals.date}
          </span>
        )}
      </div>

      <details className="text-xs text-zinc-400">
        <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors">
          ¿Cómo interpretar estos datos? (SEC 13F / N-PORT)
        </summary>
        <div className="mt-2 space-y-1.5 leading-relaxed text-[11px] bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.06]">
          <p>
            • <strong>SEC Form 13F</strong>: Declaración trimestral obligatoria de gestores institucionales con más de $100M bajo gestión (BlackRock, Vanguard, Berkshire Hathaway, etc.).
          </p>
          <p>
            • Se publica hasta 45 días tras el cierre del trimestre y refleja posiciones largas en renta variable estadounidense.
          </p>
        </div>
      </details>

      {isPending && <p className="text-xs text-zinc-400 py-3">Consultando titularidad institucional y declaraciones 13F…</p>}

      {error && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 space-y-1">
          <p className="text-xs">{error.message}</p>
          <button className="underline text-[10px]" onClick={() => refetch()}>
            Reintentar
          </button>
        </div>
      )}

      {data?.message && <p className="text-xs text-amber-200">{data.message}</p>}
      {data?.warnings.map((w) => (
        <p key={w} className="text-xs text-amber-200">
          {w}
        </p>
      ))}

      {/* 1. Métricas Principales (KPIs de Propiedad) */}
      {signals && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
            <span className="text-[10px] text-zinc-500 block">% Institucional</span>
            <strong className="text-sm sm:text-base font-bold text-sky-400 block">
              {signals.institutionalPct !== null && signals.institutionalPct !== undefined
                ? `${signals.institutionalPct.toFixed(1)}%`
                : "N/D"}
            </strong>
            <span className="text-[9px] text-zinc-500">Capital profesional</span>
          </div>

          <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
            <span className="text-[10px] text-zinc-500 block">% Insiders Directivos</span>
            <strong className="text-sm sm:text-base font-bold text-emerald-400 block">
              {signals.insidersPct !== null && signals.insidersPct !== undefined
                ? `${signals.insidersPct.toFixed(1)}%`
                : "N/D"}
            </strong>
            <span className="text-[9px] text-zinc-500">Fundadores y ejecutivos</span>
          </div>

          <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
            <span className="text-[10px] text-zinc-500 block">Total Gestores</span>
            <strong className="text-sm sm:text-base font-bold text-zinc-200 block">
              {signals.institutionsCount ? number(signals.institutionsCount) : (latest?.managers ? number(latest.managers) : "N/D")}
            </strong>
            <span className="text-[9px] text-zinc-500">Fondos declarantes</span>
          </div>

          <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
            <span className="text-[10px] text-zinc-500 block">Concentración Top 10</span>
            <strong className="text-sm sm:text-base font-bold text-amber-300 block">
              {signals.topTenSharePct !== null && signals.topTenSharePct !== undefined
                ? `${signals.topTenSharePct.toFixed(1)}%`
                : "N/D"}
            </strong>
            <span className="text-[9px] text-zinc-500">Ponderación top 10</span>
          </div>
        </div>
      )}

      {/* 2. Sección Opción 2: Superinversores Detectados (Copycat 13F) */}
      {superinvestors.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-500/[0.05] border border-amber-500/20 space-y-2">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-[11px]">
            <Award className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Superinversores Legendarios Detectados en Cartera (Copycat 13F)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {superinvestors.map((s, idx) => (
              <div
                key={idx}
                className="p-2 rounded-lg bg-black/40 border border-amber-500/20 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-white text-[11px] block">{s.superinvestor}</span>
                  <span className="text-[10px] text-zinc-400">
                    {number(s.shares)} accs · {formatUsd(s.value)}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] font-bold text-amber-300 block">{s.pctHeld.toFixed(2)}% empresa</span>
                  <span
                    className={`text-[9px] font-bold ${
                      s.pctChange > 0
                        ? "text-emerald-400"
                        : s.pctChange < 0
                        ? "text-rose-400"
                        : "text-zinc-400"
                    }`}
                  >
                    {s.pctChange > 0 ? `+${s.pctChange}%` : s.pctChange < 0 ? `${s.pctChange}%` : "Mantiene"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Gráfico Histórico si existe */}
      {history.length > 0 && (
        <>
          <div className="h-56 w-full" data-testid="ownership-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 10, right: 15, bottom: 5, left: 0 }}>
                <XAxis dataKey="date" tickFormatter={(d) => String(d).slice(0, 7)} minTickGap={30} fontSize={10} />
                <YAxis width={45} fontSize={10} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line
                  type="linear"
                  dataKey="managers"
                  name="Gestores 13F"
                  stroke="#38bdf8"
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="linear"
                  dataKey="funds"
                  name="Fondos N-PORT"
                  stroke="#a78bfa"
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <caption className="sr-only">Evolución trimestral de tenedores declarados</caption>
              <thead className="text-zinc-400">
                <tr>
                  <th className="p-2">Cierre</th>
                  <th className="p-2">Fondos N-PORT</th>
                  <th className="p-2">Gestores 13F</th>
                  <th className="p-2">Δ gestores</th>
                  <th className="p-2">Acciones 13F</th>
                  <th className="p-2">Δ acciones comparable</th>
                  <th className="p-2">Cobertura</th>
                </tr>
              </thead>
              <tbody>
                {history.map((p, i) => (
                  <tr key={p.date} className="border-t border-white/10">
                    <td className="p-2">{p.date}</td>
                    <td className="p-2">{number(p.funds)}</td>
                    <td className="p-2">{number(p.managers)}</td>
                    <td className="p-2">{number(managerChange(p, history[i - 1]))}</td>
                    <td className="p-2">{number(p.shares)}</td>
                    <td className="p-2">{percent(p.comparableSharesChangePct)}</td>
                    <td className="p-2">
                      {p.managers === null
                        ? "Solo fondos"
                        : p.combined
                        ? "Mixto / incompleto"
                        : p.confidential
                        ? "Con posiciones confidenciales"
                        : "Trimestre cerrado"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* 4. Tabla de Mayores Tenedores Institucionales */}
      {topHolders.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-zinc-300 font-bold text-[11px]">
            <span>Mayores Gestores Institucionales (Top 10)</span>
            <span className="text-[10px] text-zinc-500 font-normal">Declaración Form 13F</span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/[0.06]">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-white/[0.04] text-zinc-400 border-b border-white/[0.06]">
                <tr>
                  <th className="py-2 px-3">Gestora / Institución</th>
                  <th className="py-2 px-3 text-right">Acciones</th>
                  <th className="py-2 px-3 text-right">Valor Mercado</th>
                  <th className="py-2 px-3 text-right">% Empresa</th>
                  <th className="py-2 px-3 text-right">Δ Trimestre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {topHolders.map((h, i) => {
                  const isPositive = h.pctChange > 0;
                  const isNegative = h.pctChange < 0;
                  return (
                    <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-2 px-3 text-white font-medium whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {h.superinvestor && (
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" title="Superinversor" />
                          )}
                          <span>{h.holder}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right text-zinc-300 whitespace-nowrap">{number(h.shares)}</td>
                      <td className="py-2 px-3 text-right text-sky-400 font-bold whitespace-nowrap">
                        {formatUsd(h.value)}
                      </td>
                      <td className="py-2 px-3 text-right text-zinc-200 whitespace-nowrap">{h.pctHeld.toFixed(2)}%</td>
                      <td
                        className={`py-2 px-3 text-right font-bold whitespace-nowrap ${
                          isPositive ? "text-emerald-400" : isNegative ? "text-rose-400" : "text-zinc-500"
                        }`}
                      >
                        {isPositive ? `+${h.pctChange.toFixed(1)}%` : isNegative ? `${h.pctChange.toFixed(1)}%` : "0.0%"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Desplegable de Fondos Mutuos Principales */}
      {mutualFunds.length > 0 && (
        <div className="pt-1">
          <button
            onClick={() => setShowMutualFunds(!showMutualFunds)}
            className="w-full flex items-center justify-between p-2 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] text-zinc-300 transition-colors"
          >
            <span className="font-bold text-[11px]">
              {showMutualFunds ? "Ocultar" : "Ver"} principales Fondos Indexados y ETFs ({mutualFunds.length})
            </span>
            {showMutualFunds ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showMutualFunds && (
            <div className="mt-2 overflow-x-auto rounded-xl border border-white/[0.06] max-h-56 overflow-y-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white/[0.04] text-zinc-400 border-b border-white/[0.06] sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Fondo / ETF</th>
                    <th className="py-2 px-3 text-right">Acciones</th>
                    <th className="py-2 px-3 text-right">Valor Mercado</th>
                    <th className="py-2 px-3 text-right">% Cartera</th>
                    <th className="py-2 px-3 text-right">Δ Trimestre</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {mutualFunds.map((mf, i) => (
                    <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-2 px-3 text-zinc-200 whitespace-nowrap">{mf.holder}</td>
                      <td className="py-2 px-3 text-right text-zinc-400 whitespace-nowrap">{number(mf.shares)}</td>
                      <td className="py-2 px-3 text-right text-sky-400 whitespace-nowrap">{formatUsd(mf.value)}</td>
                      <td className="py-2 px-3 text-right text-zinc-300 whitespace-nowrap">{mf.pctHeld.toFixed(2)}%</td>
                      <td
                        className={`py-2 px-3 text-right font-bold whitespace-nowrap ${
                          mf.pctChange > 0 ? "text-emerald-400" : mf.pctChange < 0 ? "text-rose-400" : "text-zinc-500"
                        }`}
                      >
                        {mf.pctChange > 0 ? `+${mf.pctChange.toFixed(1)}%` : mf.pctChange < 0 ? `${mf.pctChange.toFixed(1)}%` : "0.0%"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Pie de datos */}
      {data && (
        <p className="text-[10px] text-zinc-500 pt-1">
          {data.source} · Consultado {new Date(data.retrievedAt).toLocaleString("es-ES")}. Datos oficiales extraídos de declaraciones trimestrales Form 13F / N-PORT ante la SEC.
        </p>
      )}
    </section>
  );
}
