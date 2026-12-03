"use client";

import { AlertTriangle, CheckCircle2, Landmark } from "lucide-react";
import {
  formatCompactCurrencyEs,
  formatMultipleEs,
} from "@/lib/fundamentalFormat";
import type {
  FundamentalHistoryPoint,
  FundamentalPeriodType,
  HistoricalMedians,
} from "@/types/fundamentals";

interface BalanceDebtCardProps {
  history: FundamentalHistoryPoint[];
  medians: HistoricalMedians;
  currency: string;
  periodType?: FundamentalPeriodType;
}

export default function BalanceDebtCard({
  history,
  medians,
  currency,
  periodType = "annual",
}: BalanceDebtCardProps) {
  const latest = history.length > 0 ? history[history.length - 1] : null;

  const cash = latest?.cashAndEquivalents ?? null;
  const debt = latest?.totalDebt ?? null;
  const netDebt = latest?.netDebt ?? null;
  const netDebtToEbitda = latest?.netDebtToEbitda ?? null;
  const debtToEquity = latest?.debtToEquity ?? null;
  const currentRatio = latest?.currentRatio ?? null;
  const interestCoverage = latest?.interestCoverage ?? null;

  const hasNetCash = netDebt != null && netDebt <= 0;

  return (
    <section
      aria-label="Balance, deuda y solvencia"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Landmark className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white truncate">
            Balance, deuda y solvencia
          </h2>
        </div>
        <span className="text-xs text-zinc-400 font-mono tabular-nums shrink-0">
          {latest?.period || "Reciente"}
        </span>
      </div>

      {/* Banner de conclusión: Caja neta / Deuda neta */}
      <div
        className={`px-3.5 py-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-xs ${
          netDebt == null
            ? "bg-white/[0.03] border-white/[0.07] text-zinc-300"
            : hasNetCash
              ? "bg-emerald-500/[0.08] border-emerald-500/20 text-emerald-300"
              : "bg-amber-500/[0.08] border-amber-500/20 text-amber-200"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {netDebt != null &&
            (hasNetCash ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            ))}
          <span className="font-semibold">
            {netDebt == null
              ? "Posición neta no disponible"
              : hasNetCash
                ? "Caja neta"
                : "Deuda neta"}
          </span>
          {netDebt != null && (
            <span className="text-zinc-300 hidden sm:inline">
              {hasNetCash
                ? "La liquidez supera la deuda financiera total"
                : "La deuda financiera supera la caja disponible"}
            </span>
          )}
        </div>

        <span className="font-mono tabular-nums font-semibold shrink-0">
          {formatCompactCurrencyEs(netDebt, currency, 2)}
        </span>
      </div>

      {/* Desglose en 3 columnas (apiladas en móvil, 3 cols en sm+) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] border-y border-white/[0.06]">
        <div className="py-3 sm:pr-4">
          <span className="text-xs text-zinc-400 block">
            Caja e inversiones
          </span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-emerald-400">
            {formatCompactCurrencyEs(cash, currency, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Liquidez e inversiones a corto plazo
          </span>
        </div>

        <div className="py-3 sm:px-4">
          <span className="text-xs text-zinc-400 block">Deuda total</span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-rose-400">
            {formatCompactCurrencyEs(debt, currency, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Bonos, préstamos y arrendamientos
          </span>
        </div>

        <div className="py-3 sm:pl-4">
          <span className="text-xs text-zinc-400 block">Deuda neta</span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
            {formatCompactCurrencyEs(netDebt, currency, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Deuda total menos caja
          </span>
        </div>
      </div>

      {/* Rejilla 2x2 (móvil) / 4 cols (desktop) de ratios de solvencia */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 border-b border-white/[0.06] pb-4">
        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">
            Deuda neta / EBITDA
          </span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
            {netDebtToEbitda != null
              ? `${formatMultipleEs(netDebtToEbitda, 2)}${hasNetCash ? " (caja)" : ""}`
              : "—"}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            {periodType === "quarterly" && netDebtToEbitda == null
              ? "Ver en Anual / TTM"
              : medians.netDebtToEbitda != null
                ? `Mediana: ${formatMultipleEs(medians.netDebtToEbitda, 2)}`
                : "Interpretar según ciclo"}
          </span>
        </div>

        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">
            Liquidez corriente
          </span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-emerald-400">
            {formatMultipleEs(currentRatio, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            {medians.currentRatio != null
              ? `Mediana: ${formatMultipleEs(medians.currentRatio, 2)}`
              : "Activo cte. / pasivo cte."}
          </span>
        </div>

        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">
            Deuda / patrimonio
          </span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
            {formatMultipleEs(debtToEquity, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Grado de apalancamiento
          </span>
        </div>

        <div>
          <span className="text-xs text-zinc-400 block">
            Cobertura de intereses
          </span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-sky-300">
            {interestCoverage != null
              ? formatMultipleEs(interestCoverage, interestCoverage >= 20 ? 0 : 1)
              : "—"}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            EBIT / gastos financieros
          </span>
        </div>
      </div>

      {/* Histórico desplegable */}
      <details className="text-xs text-zinc-400">
        <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
          Deuda a corto plazo e histórico
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-xs whitespace-nowrap border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] text-zinc-400">
                <th className="py-2 pr-3 text-left font-medium">Período</th>
                {[
                  "Caja + inv.",
                  "Deuda total",
                  "Deuda corriente",
                  "Deuda neta",
                  "Cobertura intereses",
                ].map((label) => (
                  <th className="py-2 px-2 font-medium" key={label}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {history.map((p) => (
                <tr key={p.date}>
                  <th className="py-2 pr-3 text-left font-normal font-mono tabular-nums text-zinc-300">
                    {p.period}
                  </th>
                  <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                    {formatCompactCurrencyEs(p.cashAndEquivalents, currency, 2)}
                  </td>
                  <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                    {formatCompactCurrencyEs(p.totalDebt, currency, 2)}
                  </td>
                  <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                    {formatCompactCurrencyEs(p.shortTermDebt, currency, 2)}
                  </td>
                  <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                    {formatCompactCurrencyEs(p.netDebt, currency, 2)}
                  </td>
                  <td className="py-2 pl-2 font-mono tabular-nums text-zinc-200">
                    {formatMultipleEs(p.interestCoverage, 1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2.5 text-[11px] text-zinc-400 leading-relaxed">
          La deuda corriente refleja la clasificación del balance y puede incluir arrendamientos; no sustituye un calendario contractual de vencimientos. Caja incluye inversiones a corto plazo cuando están publicadas.
        </p>
      </details>
    </section>
  );
}
