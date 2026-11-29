"use client";

import { Scale, Target } from "lucide-react";
import {
  formatDecimalEs,
  formatMultipleEs,
  formatPercentEs,
  formatPriceEs,
} from "@/lib/fundamentalFormat";
import type {
  HistoricalMultiplesPoint,
  ValuationSummary,
} from "@/types/fundamentals";
import { ValuationSkeleton } from "./FundamentalsSkeleton";

interface ValuationCardProps {
  valuation?: ValuationSummary | null;
  historicalMultiples: HistoricalMultiplesPoint[];
  currentPrice?: number | null;
  currency: string;
  historicalPending?: boolean;
}

const RECOMMENDATION_LABELS: Record<
  string,
  { label: string; className: string }
> = {
  strong_buy: {
    label: "Compra fuerte",
    className: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
  },
  buy: {
    label: "Compra",
    className: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
  },
  hold: {
    label: "Mantener",
    className: "bg-white/[0.05] text-zinc-200 border-white/[0.12]",
  },
  underperform: {
    label: "Infraponderar",
    className: "bg-amber-500/10 text-amber-200 border-amber-500/25",
  },
  sell: {
    label: "Venta",
    className: "bg-rose-500/10 text-rose-300 border-rose-500/25",
  },
};

export default function ValuationCard({
  valuation,
  historicalMultiples,
  currentPrice,
  currency,
  historicalPending = false,
}: ValuationCardProps) {
  if (historicalPending && !valuation) {
    return <ValuationSkeleton />;
  }

  const v: ValuationSummary = valuation ?? {};

  const targetMean = v.targetMeanPrice ?? null;
  const targetLow = v.targetLowPrice ?? null;
  const targetHigh = v.targetHighPrice ?? null;

  const upsidePct =
    currentPrice != null &&
    targetMean != null &&
    currentPrice > 0
      ? ((targetMean - currentPrice) / currentPrice) * 100
      : null;

  const recKey = v.recommendationKey?.toLowerCase() ?? null;
  const recBadge = recKey
    ? RECOMMENDATION_LABELS[recKey] ?? {
        label: recKey.replace(/_/g, " "),
        className: "bg-white/[0.05] text-zinc-200 border-white/[0.12]",
      }
    : null;

  // Banda de precio objetivo del consenso (Low · Precio actual · Mean · High)
  const hasRange =
    targetLow != null && targetHigh != null && targetHigh > targetLow;

  const clampPct = (val: number, min: number, max: number) =>
    Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));

  const rangeMin = hasRange
    ? Math.min(targetLow, currentPrice ?? targetLow)
    : 0;
  const rangeMax = hasRange
    ? Math.max(targetHigh, currentPrice ?? targetHigh)
    : 1;

  const lowPos = hasRange ? clampPct(targetLow, rangeMin, rangeMax) : 0;
  const highPos = hasRange ? clampPct(targetHigh, rangeMin, rangeMax) : 100;
  const meanPos =
    hasRange && targetMean != null
      ? clampPct(targetMean, rangeMin, rangeMax)
      : null;
  const currentPos =
    hasRange && currentPrice != null
      ? clampPct(currentPrice, rangeMin, rangeMax)
      : null;

  return (
    <section
      aria-label="Múltiplos de valoración y consenso"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      {/* Cabecera */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Scale className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white truncate">
            Múltiplos de valoración y consenso
          </h2>
        </div>
        {recBadge && (
          <span
            className={`text-[11px] font-medium px-2.5 py-0.5 rounded-md border shrink-0 ${recBadge.className}`}
          >
            Consenso: {recBadge.label}
          </span>
        )}
      </div>

      {/* Múltiplos principales (rejilla hairline 2x2 / 4 cols) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 border-b border-white/[0.06] pb-4">
        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">PER (TTM)</span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
            {formatMultipleEs(v.trailingPE, 1)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Últimos 12 meses
          </span>
        </div>

        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">Forward PER</span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-sky-300">
            {formatMultipleEs(v.forwardPE, 1)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Beneficio estimado
          </span>
        </div>

        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">EV / EBITDA</span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
            {formatMultipleEs(v.enterpriseToEbitda, 1)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Valor empresa / EBITDA
          </span>
        </div>

        <div>
          <span className="text-xs text-zinc-400 block">P / Ventas</span>
          <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
            {formatMultipleEs(v.priceToSales, 1)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Capitalización / ventas
          </span>
        </div>
      </div>

      {/* Fila secundaria de múltiplos adicionales */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 border-b border-white/[0.06] pb-4">
        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">PEG</span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-100">
            {formatDecimalEs(v.pegRatio, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            PER ajustado a crecimiento
          </span>
        </div>

        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">
            P / Valor contable
          </span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-100">
            {formatMultipleEs(v.priceToBook, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Precio sobre patrimonio
          </span>
        </div>

        <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
          <span className="text-xs text-zinc-400 block">EV / Ingresos</span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-100">
            {formatMultipleEs(v.enterpriseToRevenue, 1)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Valor empresa / ventas
          </span>
        </div>

        <div>
          <span className="text-xs text-zinc-400 block">
            Rentabilidad por dividendo
          </span>
          <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-zinc-100">
            {formatPercentEs(v.dividendYield, 2)}
          </span>
          <span className="mt-0.5 block text-[11px] text-zinc-400">
            Dividendo anualizado
          </span>
        </div>
      </div>

      {/* Consenso de precio objetivo y banda de dispersión */}
      {(targetMean != null || hasRange) && (
        <div className="space-y-3 border-b border-white/[0.06] pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Target className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <span
                className="text-xs sm:text-sm font-semibold text-white"
                data-testid="analyst-target"
              >
                Precio objetivo medio:{" "}
                <span className="font-mono tabular-nums">
                  {formatPriceEs(targetMean, currency, 2)}
                </span>
              </span>
              {v.numberOfAnalystOpinions != null && v.numberOfAnalystOpinions > 0 && (
                <span className="text-xs text-zinc-400">
                  (
                  <span className="font-mono tabular-nums">
                    {v.numberOfAnalystOpinions}
                  </span>{" "}
                  analistas)
                </span>
              )}
            </div>

            {upsidePct != null && (
              <span
                className={`text-xs font-semibold font-mono tabular-nums px-2 py-0.5 rounded-md border ${
                  upsidePct >= 0
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                    : "bg-rose-500/10 text-rose-300 border-rose-500/20"
                }`}
              >
                {formatPercentEs(upsidePct, 1, true)} al consenso
              </span>
            )}
          </div>

          {hasRange && (
            <div className="space-y-2 pt-1">
              <div className="relative h-2.5 rounded-full bg-white/[0.06]">
                {/* Segmento entre targetLow y targetHigh */}
                <div
                  className="absolute inset-y-0 rounded-full bg-sky-500/30 border border-sky-400/30"
                  style={{
                    left: `${lowPos}%`,
                    width: `${Math.max(2, highPos - lowPos)}%`,
                  }}
                />

                {/* Marca de media de consenso */}
                {meanPos != null && (
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-sky-400 border border-[#080b11]"
                    style={{ left: `${meanPos}%` }}
                    title={`Media: ${formatPriceEs(targetMean, currency, 2)}`}
                  />
                )}

                {/* Marca de precio actual */}
                {currentPos != null && (
                  <div
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white border-2 border-[#080b11] shadow"
                    style={{ left: `${currentPos}%` }}
                    title={`Precio actual: ${formatPriceEs(currentPrice, currency, 2)}`}
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-zinc-400 block">Mínimo</span>
                  <span className="font-mono tabular-nums text-zinc-200 font-medium">
                    {formatPriceEs(targetLow, currency, 2)}
                  </span>
                </div>
                <div className="text-center">
                  <span className="text-zinc-400 block">
                    {currentPrice != null ? "Precio actual" : "Media"}
                  </span>
                  <span className="font-mono tabular-nums text-white font-semibold">
                    {currentPrice != null
                      ? formatPriceEs(currentPrice, currency, 2)
                      : formatPriceEs(targetMean, currency, 2)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-zinc-400 block">Máximo</span>
                  <span className="font-mono tabular-nums text-zinc-200 font-medium">
                    {formatPriceEs(targetHigh, currency, 2)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Múltiplos históricos */}
      <div className="space-y-2">
        <h3 className="text-xs font-medium text-zinc-300">
          Múltiplos históricos disponibles
        </h3>

        {historicalPending && historicalMultiples.length === 0 ? (
          <div
            className="min-h-[168px] space-y-2 pt-1 animate-pulse motion-reduce:animate-none"
            aria-busy="true"
            aria-label="Cargando múltiplos históricos"
          >
            <div className="h-6 rounded bg-white/[0.05]" />
            <div className="h-7 rounded bg-white/[0.04]" />
            <div className="h-7 rounded bg-white/[0.04]" />
            <div className="h-7 rounded bg-white/[0.04]" />
          </div>
        ) : historicalMultiples.length === 0 ? (
          <p className="text-xs text-zinc-400">
            Múltiplos históricos no disponibles en el proveedor.
          </p>
        ) : (
          <div className="overflow-x-auto no-scrollbar">
            <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
              <thead>
                <tr className="border-b border-white/[0.07] text-zinc-400">
                  <th className="py-2 pr-3 font-medium">Período</th>
                  <th className="py-2 px-2 text-right font-medium">PER (TTM)</th>
                  <th className="py-2 px-2 text-right font-medium">Forward PER</th>
                  <th className="py-2 px-2 text-right font-medium">EV / EBITDA</th>
                  <th className="py-2 pl-2 text-right font-medium">P / Ventas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {historicalMultiples.map((m, idx) => (
                  <tr
                    key={`${m.period}-${idx}`}
                    className="hover:bg-white/[0.02]"
                  >
                    <td className="py-2 pr-3 text-zinc-200 font-mono tabular-nums font-medium">
                      {m.period}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-white">
                      {formatMultipleEs(m.trailingPE, 1)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-sky-300">
                      {formatMultipleEs(m.forwardPE, 1)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-zinc-200">
                      {formatMultipleEs(m.enterpriseToEbitda, 1)}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums text-zinc-300">
                      {formatMultipleEs(m.priceToSales, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Nota metodológica */}
      <details className="text-xs text-zinc-400 pt-1">
        <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
          Cobertura y lectura de la valoración
        </summary>
        <p className="mt-2 text-[11px] text-zinc-400 leading-relaxed">
          El consenso no es una valoración propia ni una rentabilidad garantizada. Histórico:{" "}
          <span className="font-mono tabular-nums text-zinc-300">
            {historicalMultiples.length}
          </span>{" "}
          observaciones disponibles
          {historicalMultiples.length > 0
            ? `, de ${historicalMultiples.at(-1)!.period} a ${historicalMultiples[0].period}`
            : ""}
          . Los múltiplos deben contrastarse con crecimiento, márgenes, deuda y negocios comparables; un PER bajo no implica infravaloración.
        </p>
      </details>
    </section>
  );
}
