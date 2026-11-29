"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CandlestickChart, Activity, AlertCircle } from "lucide-react";
import { computeTechnicalSummary, type DailyCandle } from "@/lib/technicalIndicators";
import { formatDecimalEs, formatPercentEs, formatPriceEs } from "@/lib/fundamentalFormat";

interface TechnicalEntryCardProps {
  ticker: string;
  currency?: string | null;
  showReturns?: boolean;
  onOpenTechnicalChart?: () => void;
}

interface AssetDetailsPayload {
  candles?: DailyCandle[];
  stats?: {
    fiftyTwoWeekHigh?: number | null;
    fiftyTwoWeekLow?: number | null;
  };
  currency?: string;
}

function describeRsi(rsi: number | null): string {
  if (rsi == null) return "Sin suficientes sesiones";
  if (rsi <= 35) return "Zona de sobreventa / debilidad";
  if (rsi >= 70) return "Zona extendida / sobrecompra";
  return "Zona intermedia";
}

export default function TechnicalEntryCard({
  ticker,
  currency,
  showReturns = false,
  onOpenTechnicalChart,
}: TechnicalEntryCardProps) {
  const { data, isLoading, isError, refetch } = useQuery<AssetDetailsPayload>({
    queryKey: ["fundamentals-technical-1y", ticker],
    queryFn: async () => {
      const res = await fetch(
        `/api/asset/details?ticker=${encodeURIComponent(ticker)}&timeframe=1Y`,
      );
      if (!res.ok) throw new Error("No se pudieron cargar las cotizaciones técnicas.");
      return res.json();
    },
    enabled: !!ticker,
    staleTime: 15 * 60 * 1000,
    retry: 1,
  });

  const summary = useMemo(() => {
    if (!data?.candles?.length) return null;
    return computeTechnicalSummary(data.candles, {
      fiftyTwoWeekHigh: data.stats?.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: data.stats?.fiftyTwoWeekLow,
    });
  }, [data]);

  const displayCurrency = currency || data?.currency || "USD";

  return (
    <section
      aria-label="Contexto técnico de entrada"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">
              Contexto técnico de entrada
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            Medias móviles, RSI y distancia a máximos para contextualizar el momento de entrada.
          </p>
        </div>

        {onOpenTechnicalChart && (
          <button
            type="button"
            onClick={onOpenTechnicalChart}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/25 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <CandlestickChart className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Abrir velas</span>
          </button>
        )}
      </div>

      {isLoading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 animate-pulse motion-reduce:animate-none">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="space-y-2 py-2">
              <div className="h-3 w-20 rounded bg-white/[0.06]" />
              <div className="h-6 w-16 rounded bg-white/[0.08]" />
              <div className="h-3 w-24 rounded bg-white/[0.04]" />
            </div>
          ))}
        </div>
      )}

      {isError && !isLoading && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200 py-1">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            No se pudo obtener el histórico técnico de 1 año.
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline text-amber-100 hover:text-white rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            Reintentar
          </button>
        </div>
      )}

      {!isLoading && !isError && summary && (
        <>
          {showReturns && (
            <div className="grid grid-cols-3 divide-x divide-white/[0.06] border-b border-white/[0.06] pb-3.5">
              {[
                { label: "Rentabilidad 1M", value: summary.return1mPct },
                { label: "Rentabilidad 6M", value: summary.return6mPct },
                { label: "Rentabilidad 1A", value: summary.return1yPct },
              ].map((item, idx) => (
                <div key={item.label} className={idx === 0 ? "pr-3" : idx === 2 ? "pl-3" : "px-3"}>
                  <div className="text-[11px] text-zinc-400">{item.label}</div>
                  <div
                    className={`mt-1 text-base sm:text-lg font-mono font-semibold tabular-nums ${
                      item.value == null
                        ? "text-zinc-400"
                        : item.value >= 0
                          ? "text-emerald-400"
                          : "text-rose-400"
                    }`}
                  >
                    {formatPercentEs(item.value, 1, true)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 sm:divide-x divide-white/[0.06]">
            {/* 1. Distancia SMA 50 */}
            <div className="py-2.5 sm:py-1 pr-3">
              <div className="text-[11px] text-zinc-400">Precio vs. SMA 50</div>
              <div
                className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
                  summary.distanceToSma50Pct == null
                    ? "text-zinc-400"
                    : summary.distanceToSma50Pct >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                }`}
              >
                {formatPercentEs(summary.distanceToSma50Pct, 1, true)}
              </div>
              <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                {summary.sma50 != null
                  ? `Media: ${formatPriceEs(summary.sma50, displayCurrency)}`
                  : "Menos de 50 sesiones"}
              </div>
            </div>

            {/* 2. Distancia SMA 200 */}
            <div className="py-2.5 sm:py-1 pl-3 sm:px-3">
              <div className="text-[11px] text-zinc-400">Precio vs. SMA 200</div>
              <div
                className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
                  summary.distanceToSma200Pct == null
                    ? "text-zinc-400"
                    : summary.distanceToSma200Pct >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                }`}
              >
                {formatPercentEs(summary.distanceToSma200Pct, 1, true)}
              </div>
              <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                {summary.sma200 != null
                  ? `Media: ${formatPriceEs(summary.sma200, displayCurrency)}`
                  : "Menos de 200 sesiones"}
              </div>
            </div>

            {/* 3. RSI-14 */}
            <div className="py-2.5 sm:py-1 pr-3 sm:px-3 border-t border-white/[0.06] sm:border-t-0">
              <div className="text-[11px] text-zinc-400">RSI (14 sesiones)</div>
              <div
                className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
                  summary.rsi14 == null
                    ? "text-zinc-400"
                    : summary.rsi14 <= 35
                      ? "text-emerald-400"
                      : summary.rsi14 >= 70
                        ? "text-amber-300"
                        : "text-zinc-100"
                }`}
              >
                {summary.rsi14 != null ? formatDecimalEs(summary.rsi14, 1) : "—"}
              </div>
              <div className="text-[11px] text-zinc-400 mt-0.5">{describeRsi(summary.rsi14)}</div>
            </div>

            {/* 4. Caída desde máximo 52s */}
            <div className="py-2.5 sm:py-1 pl-3 border-t border-white/[0.06] sm:border-t-0">
              <div className="text-[11px] text-zinc-400">Desde máx. 52 sem.</div>
              <div
                className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
                  summary.drawdownFrom52wHighPct == null
                    ? "text-zinc-400"
                    : summary.drawdownFrom52wHighPct <= -15
                      ? "text-amber-300"
                      : "text-zinc-100"
                }`}
              >
                {formatPercentEs(summary.drawdownFrom52wHighPct, 1, true)}
              </div>
              <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                {summary.high52w != null
                  ? `Máx: ${formatPriceEs(summary.high52w, displayCurrency)}`
                  : "—"}
              </div>
            </div>
          </div>

          {/* Barra de rango 52 semanas */}
          {summary.low52w != null &&
            summary.high52w != null &&
            summary.positionIn52wRangePct != null && (
              <div className="pt-3 border-t border-white/[0.06] space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Rango 52 semanas</span>
                  <span className="font-mono tabular-nums text-zinc-300">
                    Actual: {formatPriceEs(summary.currentPrice, displayCurrency)}
                  </span>
                </div>
                <div className="relative h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full bg-sky-400/40 origin-left transition-transform duration-300"
                    style={{
                      transform: `scaleX(${Math.max(0.02, summary.positionIn52wRangePct / 100)})`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-zinc-400">
                  <span>Mín {formatPriceEs(summary.low52w, displayCurrency)}</span>
                  <span>Máx {formatPriceEs(summary.high52w, displayCurrency)}</span>
                </div>
              </div>
            )}
        </>
      )}
    </section>
  );
}
