"use client";

import { useMemo } from "react";
import { Coins } from "lucide-react";
import type { FundamentalHistoryPoint, FundamentalPeriodType } from "@/types/fundamentals";
import {
  formatCompactCurrencyEs,
  formatPercentEs,
  isSameCurrency,
} from "@/lib/fundamentalFormat";

interface ShareholderReturnCardProps {
  history: FundamentalHistoryPoint[];
  currency: string;
  marketCurrency?: string | null;
  periodType?: FundamentalPeriodType;
  dividendYield?: number | null;
  marketCap?: number | null;
}

export default function ShareholderReturnCard({
  history,
  currency,
  marketCurrency,
  periodType = "annual",
  dividendYield,
  marketCap,
}: ShareholderReturnCardProps) {
  const metrics = useMemo(() => {
    const published = history.filter((p) => !p.isForecast);
    const latest = published.at(-1);
    if (!latest) return null;

    const dividendsPaid =
      latest.dividendsPaid != null && Number.isFinite(latest.dividendsPaid)
        ? Math.abs(latest.dividendsPaid)
        : null;
    const repurchases =
      latest.repurchases != null && Number.isFinite(latest.repurchases)
        ? Math.abs(latest.repurchases)
        : null;
    const fcf =
      latest.freeCashFlow != null && Number.isFinite(latest.freeCashFlow)
        ? latest.freeCashFlow
        : null;

    const validMarketCap =
      marketCap != null && Number.isFinite(marketCap) && marketCap > 0 ? marketCap : null;

    const sameCurrency = isSameCurrency(marketCurrency, currency);
    const canComputeFlowYield = periodType !== "quarterly" && sameCurrency;

    const divYield =
      dividendYield != null && Number.isFinite(dividendYield)
        ? dividendYield
        : canComputeFlowYield && dividendsPaid != null && validMarketCap != null
          ? (dividendsPaid / validMarketCap) * 100
          : null;

    const buybackYield =
      canComputeFlowYield && repurchases != null && validMarketCap != null
        ? (repurchases / validMarketCap) * 100
        : null;

    const shareholderYield =
      divYield != null || buybackYield != null
        ? (divYield ?? 0) + (buybackYield ?? 0)
        : null;

    const payoutOnFcf =
      dividendsPaid != null && fcf != null && fcf > 0
        ? (dividendsPaid / fcf) * 100
        : null;

    const sharePoints = published.filter(
      (p) => p.dilutedShares != null && Number.isFinite(p.dilutedShares) && p.dilutedShares > 0,
    );
    const firstShares = sharePoints.length >= 2 ? sharePoints[0] : null;
    const lastShares = sharePoints.length >= 2 ? sharePoints[sharePoints.length - 1] : null;
    const shareChangePct =
      firstShares?.dilutedShares && lastShares?.dilutedShares
        ? ((lastShares.dilutedShares / firstShares.dilutedShares) - 1) * 100
        : null;

    return {
      period: latest.period,
      dividendsPaid,
      repurchases,
      divYield,
      buybackYield,
      shareholderYield,
      payoutOnFcf,
      shareChangePct,
      shareRange:
        firstShares && lastShares ? `${firstShares.period} → ${lastShares.period}` : null,
    };
  }, [history, dividendYield, marketCap, currency, marketCurrency, periodType]);

  if (!metrics) return null;

  const isReducingShares = metrics.shareChangePct != null && metrics.shareChangePct < -0.5;
  const isDilutingShares = metrics.shareChangePct != null && metrics.shareChangePct > 1.5;

  return (
    <section
      aria-label="Retorno al accionista y dilución"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">
              Retorno al accionista y dilución
            </h2>
          </div>
          <p className="text-xs text-zinc-400">
            Dividendos, recompras brutas y evolución de acciones diluidas ({metrics.period}).
          </p>
        </div>

        {metrics.shareholderYield != null && (
          <span className="inline-flex items-baseline gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-xs">
            <span className="text-zinc-400">Shareholder Yield</span>
            <span className="font-mono font-semibold tabular-nums text-emerald-400">
              {formatPercentEs(metrics.shareholderYield, 2)}
            </span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 sm:divide-x divide-white/[0.06]">
        {/* 1. Dividend Yield */}
        <div className="py-2.5 sm:py-1 pr-3">
          <div className="text-[11px] text-zinc-400">Rentabilidad dividendo</div>
          <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-zinc-100">
            {formatPercentEs(metrics.divYield, 2)}
          </div>
          <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
            {metrics.dividendsPaid != null
              ? `Pagado: ${formatCompactCurrencyEs(metrics.dividendsPaid, currency)}`
              : "Sin dividendo publicado"}
          </div>
        </div>

        {/* 2. Buyback Yield */}
        <div className="py-2.5 sm:py-1 pl-3 sm:px-3">
          <div className="text-[11px] text-zinc-400">Buyback Yield (bruto)</div>
          <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-zinc-100">
            {formatPercentEs(metrics.buybackYield, 2)}
          </div>
          <div className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
            {metrics.repurchases != null
              ? `Recompras: ${formatCompactCurrencyEs(metrics.repurchases, currency)}`
              : "Sin recompras publicadas"}
          </div>
        </div>

        {/* 3. Payout sobre FCF */}
        <div className="py-2.5 sm:py-1 pr-3 sm:px-3 border-t border-white/[0.06] sm:border-t-0">
          <div className="text-[11px] text-zinc-400">Payout sobre FCF</div>
          <div
            className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
              metrics.payoutOnFcf == null
                ? "text-zinc-400"
                : metrics.payoutOnFcf > 80
                  ? "text-amber-300"
                  : "text-zinc-100"
            }`}
          >
            {formatPercentEs(metrics.payoutOnFcf, 1)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            {metrics.payoutOnFcf != null
              ? "Dividendos / caja libre"
              : "Solo con FCF positivo"}
          </div>
        </div>

        {/* 4. Variación acciones diluidas */}
        <div className="py-2.5 sm:py-1 pl-3 border-t border-white/[0.06] sm:border-t-0">
          <div className="text-[11px] text-zinc-400">Acciones diluidas</div>
          <div
            className={`mt-1 text-lg font-mono font-semibold tabular-nums ${
              metrics.shareChangePct == null
                ? "text-zinc-400"
                : isReducingShares
                  ? "text-emerald-400"
                  : isDilutingShares
                    ? "text-rose-400"
                    : "text-zinc-100"
            }`}
          >
            {formatPercentEs(metrics.shareChangePct, 1, true)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">
            {metrics.shareRange
              ? `${isReducingShares ? "Reduce acciones" : isDilutingShares ? "Dilución" : "Estable"} · ${metrics.shareRange}`
              : "Sin serie histórica"}
          </div>
        </div>
      </div>
    </section>
  );
}
