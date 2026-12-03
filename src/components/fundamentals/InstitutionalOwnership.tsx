"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend } from "recharts";
import { Building2, Award, ChevronDown, ChevronUp, RotateCw } from "lucide-react";
import { managerChange, type OwnershipData } from "@/lib/institutionalOwnership";
import {
  formatCompactCurrencyEs,
  formatDecimalEs,
  formatPercentEs,
  formatShortDateEs,
} from "@/lib/fundamentalFormat";

const formatInt = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "N/D"
    : value.toLocaleString("es-ES");

function OwnershipTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | null; color?: string }>;
  label?: string;
}) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-xl border border-white/[0.1] bg-[#0b101b] p-2.5 text-xs shadow-xl space-y-1.5">
      <p className="font-mono tabular-nums text-[11px] text-zinc-300 border-b border-white/[0.07] pb-1">
        {label}
      </p>
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 text-[11px]">
          <span className="flex items-center gap-1.5 font-sans text-zinc-300">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: entry.color || "#38bdf8" }}
            />
            {entry.name}
          </span>
          <span className="font-mono tabular-nums font-medium text-white">
            {formatInt(entry.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function InstitutionalOwnership({
  ticker,
  currency = "USD",
}: {
  ticker: string;
  currency?: string | null;
}) {
  const [showMutualFunds, setShowMutualFunds] = useState(false);

  const { data, isPending, isFetching, error, refetch } = useQuery<OwnershipData>({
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
  const isEmpty =
    !isPending &&
    !error &&
    !signals &&
    history.length === 0 &&
    topHolders.length === 0 &&
    superinvestors.length === 0 &&
    mutualFunds.length === 0;

  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:ring-offset-1 focus-visible:ring-offset-[#080b11]";

  return (
    <section className="space-y-4 font-sans text-xs" aria-label="Propiedad institucional">
      {/* Cabecera */}
      <div className="flex items-start justify-between flex-wrap gap-3 pb-3 border-b border-white/[0.07]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-sky-400 shrink-0">
            <Building2 aria-hidden="true" className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-white">
              <span className="font-mono tabular-nums text-sky-300">{ticker}</span> · Fondos y
              propiedad institucional (SEC 13F)
            </h3>
            <p className="text-[11px] text-zinc-400">
              Tenencia de grandes fondos, superinversores y capital profesional
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {signals?.date && (
            <span className="px-2 py-1 rounded-lg bg-white/[0.03] border border-white/[0.07] text-[11px] text-zinc-400">
              Cierre:{" "}
              <span className="font-mono tabular-nums text-zinc-200">{signals.date}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Actualizar datos institucionales"
            title="Actualizar datos institucionales"
            className={`w-8 h-8 rounded-lg border border-white/[0.08] bg-white/[0.03] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors ${focusRing}`}
          >
            <RotateCw aria-hidden="true" className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      <details className="text-xs text-zinc-400">
        <summary
          className={`cursor-pointer text-zinc-300 hover:text-white transition-colors rounded w-fit ${focusRing}`}
        >
          ¿Cómo interpretar estos datos? (SEC 13F / N-PORT)
        </summary>
        <div className="mt-2 space-y-1.5 leading-relaxed text-[11px] text-zinc-400 border-l-2 border-white/[0.1] pl-3">
          <p>
            <strong className="text-zinc-200 font-medium">SEC Form 13F</strong>: declaración
            trimestral obligatoria de gestores institucionales con más de 100 M USD bajo gestión
            (BlackRock, Vanguard, Berkshire Hathaway, etc.).
          </p>
          <p>
            Se publica hasta 45 días tras el cierre del trimestre y refleja posiciones largas en
            renta variable estadounidense.
          </p>
        </div>
      </details>

      {isPending && (
        <p className="text-xs text-zinc-400 py-3" role="status">
          Consultando titularidad institucional y declaraciones 13F…
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200 space-y-1.5"
        >
          <p className="text-xs">{error.message}</p>
          <button
            type="button"
            className={`underline text-[11px] text-amber-100 hover:text-white rounded ${focusRing}`}
            onClick={() => void refetch()}
          >
            Reintentar
          </button>
        </div>
      )}

      {data?.message && <p className="text-xs text-amber-200">{data.message}</p>}
      {data?.warnings?.map((w) => (
        <p key={w} className="text-xs text-amber-200">
          {w}
        </p>
      ))}

      {isEmpty && (
        <div className="py-5 border-y border-white/[0.06] text-center space-y-2">
          <p className="text-xs text-zinc-400">
            No se han encontrado registros institucionales 13F / N-PORT disponibles para{" "}
            <span className="font-mono text-zinc-200">{ticker}</span>.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.06] transition-colors ${focusRing}`}
          >
            <RotateCw aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Reintentar consulta</span>
          </button>
        </div>
      )}

      {/* 1. Métricas Principales (banda plana con divisores hairline, sin card-in-card) */}
      {signals && (
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] border-y border-white/[0.07]">
          <div className="py-3 px-2 sm:px-3 space-y-0.5">
            <span className="text-[11px] text-zinc-400 block">% institucional</span>
            <strong className="font-mono tabular-nums text-sm sm:text-base font-semibold text-sky-400 block">
              {formatPercentEs(signals.institutionalPct, 1)}
            </strong>
            <span className="text-[11px] text-zinc-400 block">Capital profesional</span>
          </div>

          <div className="py-3 px-2 sm:px-3 space-y-0.5">
            <span className="text-[11px] text-zinc-400 block">% insiders directivos</span>
            <strong className="font-mono tabular-nums text-sm sm:text-base font-semibold text-emerald-400 block">
              {formatPercentEs(signals.insidersPct, 1)}
            </strong>
            <span className="text-[11px] text-zinc-400 block">Fundadores y ejecutivos</span>
          </div>

          <div className="py-3 px-2 sm:px-3 space-y-0.5">
            <span className="text-[11px] text-zinc-400 block">Total gestores</span>
            <strong className="font-mono tabular-nums text-sm sm:text-base font-semibold text-zinc-100 block">
              {signals.institutionsCount
                ? formatInt(signals.institutionsCount)
                : latest?.managers
                  ? formatInt(latest.managers)
                  : "N/D"}
            </strong>
            <span className="text-[11px] text-zinc-400 block">Fondos declarantes</span>
          </div>

          <div className="py-3 px-2 sm:px-3 space-y-0.5">
            <span className="text-[11px] text-zinc-400 block">Concentración top 10</span>
            <strong className="font-mono tabular-nums text-sm sm:text-base font-semibold text-amber-300 block">
              {formatPercentEs(signals.topTenSharePct, 1)}
            </strong>
            <span className="text-[11px] text-zinc-400 block">Ponderación top 10</span>
          </div>
        </div>
      )}

      {/* 2. Superinversores detectados */}
      {superinvestors.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2 text-amber-300 font-medium text-xs">
            <Award aria-hidden="true" className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Superinversores detectados en cartera (Copycat 13F)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-x-6 border-y border-white/[0.07]">
            {superinvestors.map((s, idx) => (
              <div
                key={idx}
                className="py-2.5 flex items-center justify-between gap-3 border-b border-white/[0.06] last:border-b-0"
              >
                <div className="min-w-0">
                  <span className="font-medium text-white text-xs block truncate">
                    {s.superinvestor}
                  </span>
                  <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                    {formatInt(s.shares)} accs · {formatCompactCurrencyEs(s.value, currency)}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[11px] font-mono tabular-nums font-medium text-amber-300 block">
                    {formatPercentEs(s.pctHeld, 2)} empresa
                  </span>
                  <span
                    className={`text-[11px] font-mono tabular-nums font-medium ${
                      s.pctChange > 0
                        ? "text-emerald-400"
                        : s.pctChange < 0
                          ? "text-rose-400"
                          : "text-zinc-400"
                    }`}
                  >
                    {s.pctChange !== 0 ? formatPercentEs(s.pctChange, 1, true) : "Mantiene"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Gráfico Histórico si existe */}
      {history.length > 0 && (
        <div className="space-y-4">
          <div className="h-56 w-full" data-testid="ownership-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history} margin={{ top: 10, right: 16, bottom: 5, left: 0 }}>
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => String(d).slice(0, 7)}
                  minTickGap={30}
                  fontSize={11}
                  stroke="#a1a1aa"
                  tickLine={false}
                  axisLine={{ stroke: "#ffffff", strokeOpacity: 0.08 }}
                />
                <YAxis
                  width={48}
                  fontSize={11}
                  stroke="#a1a1aa"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={{ stroke: "#ffffff", strokeOpacity: 0.08 }}
                />
                <Tooltip content={<OwnershipTooltip />} />
                <Legend wrapperStyle={{ fontSize: "11px", color: "#a1a1aa" }} />
                <Line
                  type="linear"
                  dataKey="managers"
                  name="Gestores 13F"
                  stroke="#38bdf8"
                  strokeWidth={1.8}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="linear"
                  dataKey="funds"
                  name="Fondos N-PORT"
                  stroke="#a78bfa"
                  strokeWidth={1.8}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto border-t border-white/[0.07]">
            <table className="w-full text-xs text-left whitespace-nowrap">
              <caption className="sr-only">Evolución trimestral de tenedores declarados</caption>
              <thead className="text-zinc-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Cierre</th>
                  <th className="py-2 px-3 font-medium text-right">Fondos N-PORT</th>
                  <th className="py-2 px-3 font-medium text-right">Gestores 13F</th>
                  <th className="py-2 px-3 font-medium text-right">Δ gestores</th>
                  <th className="py-2 px-3 font-medium text-right">Acciones 13F</th>
                  <th className="py-2 px-3 font-medium text-right">Δ acciones comparable</th>
                  <th className="py-2 pl-3 font-medium">Cobertura</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {history.map((p, i) => (
                  <tr key={p.date} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-2 pr-3 font-mono tabular-nums text-zinc-200">{p.date}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300">
                      {formatInt(p.funds)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-200">
                      {formatInt(p.managers)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300">
                      {formatInt(managerChange(p, history[i - 1]))}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300">
                      {formatInt(p.shares)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300">
                      {formatPercentEs(p.comparableSharesChangePct, 1, true)}
                    </td>
                    <td className="py-2 pl-3 text-zinc-400">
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
        </div>
      )}

      {/* 4. Tabla de Mayores Tenedores Institucionales */}
      {topHolders.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <h4 className="font-medium text-zinc-200">Mayores gestores institucionales (Top 10)</h4>
            <span className="text-[11px] text-zinc-400">Declaración Form 13F</span>
          </div>

          <div className="overflow-x-auto border-y border-white/[0.07]">
            <table className="w-full text-left text-xs">
              <thead className="text-zinc-400 border-b border-white/[0.07]">
                <tr>
                  <th className="py-2 pr-3 font-medium">Gestora / Institución</th>
                  <th className="py-2 px-3 text-right font-medium">Acciones</th>
                  <th className="py-2 px-3 text-right font-medium">Valor mercado</th>
                  <th className="py-2 px-3 text-right font-medium">% empresa</th>
                  <th className="py-2 pl-3 text-right font-medium">Δ trimestre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {topHolders.map((h, i) => {
                  const isPositive = h.pctChange > 0;
                  const isNegative = h.pctChange < 0;
                  return (
                    <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-2 pr-3 text-white font-medium whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {h.superinvestor && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                              title="Superinversor"
                            />
                          )}
                          <span>{h.holder}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                        {formatInt(h.shares)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-400 font-medium whitespace-nowrap">
                        {formatCompactCurrencyEs(h.value, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                        {formatPercentEs(h.pctHeld, 2)}
                      </td>
                      <td
                        className={`py-2 pl-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          isPositive
                            ? "text-emerald-400"
                            : isNegative
                              ? "text-rose-400"
                              : "text-zinc-400"
                        }`}
                      >
                        {formatPercentEs(h.pctChange, 1, true)}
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
        <div className="pt-1 space-y-2">
          <button
            type="button"
            onClick={() => setShowMutualFunds(!showMutualFunds)}
            aria-expanded={showMutualFunds}
            className={`w-full flex items-center justify-between py-2.5 px-3 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.07] text-zinc-200 transition-colors ${focusRing}`}
          >
            <span className="font-medium text-xs">
              {showMutualFunds ? "Ocultar" : "Ver"} principales fondos indexados y ETFs (
              <span className="font-mono tabular-nums">{mutualFunds.length}</span>)
            </span>
            {showMutualFunds ? (
              <ChevronUp aria-hidden="true" className="w-4 h-4 text-zinc-400" />
            ) : (
              <ChevronDown aria-hidden="true" className="w-4 h-4 text-zinc-400" />
            )}
          </button>

          {showMutualFunds && (
            <div className="overflow-x-auto border-y border-white/[0.07] max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0b101b] text-zinc-400 border-b border-white/[0.07] sticky top-0">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Fondo / ETF</th>
                    <th className="py-2 px-3 text-right font-medium">Acciones</th>
                    <th className="py-2 px-3 text-right font-medium">Valor mercado</th>
                    <th className="py-2 px-3 text-right font-medium">% empresa</th>
                    <th className="py-2 pl-3 text-right font-medium">Δ trimestre</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {mutualFunds.map((mf, i) => (
                    <tr key={i} className="hover:bg-white/[0.02] transition-colors">
                      <td className="py-2 pr-3 text-zinc-200 whitespace-nowrap">{mf.holder}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                        {formatInt(mf.shares)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-400 whitespace-nowrap">
                        {formatCompactCurrencyEs(mf.value, currency)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                        {formatPercentEs(mf.pctHeld, 2)}
                      </td>
                      <td
                        className={`py-2 pl-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          mf.pctChange > 0
                            ? "text-emerald-400"
                            : mf.pctChange < 0
                              ? "text-rose-400"
                              : "text-zinc-400"
                        }`}
                      >
                        {mf.pctChange === 0
                          ? `${formatDecimalEs(0, 1)}%`
                          : formatPercentEs(mf.pctChange, 1, true)}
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
        <p className="text-[11px] text-zinc-400 pt-1">
          {data.source} · Consultado{" "}
          <span className="font-mono tabular-nums">{formatShortDateEs(data.retrievedAt)}</span>.
          Datos oficiales extraídos de declaraciones trimestrales Form 13F / N-PORT ante la SEC.
        </p>
      )}
    </section>
  );
}
