"use client";

import { Coins } from "lucide-react";
import {
  formatCompactCurrencyEs,
  formatDecimalEs,
  formatMultipleEs,
  formatPercentEs,
  formatPriceEs,
  isSameCurrency,
} from "@/lib/fundamentalFormat";
import type {
  FundamentalHistoryPoint,
  FundamentalPeriodType,
  HistoricalMedians,
} from "@/types/fundamentals";
import CapexChart from "./CapexChart";

interface CashFlowCardProps {
  history: FundamentalHistoryPoint[];
  medians: HistoricalMedians;
  currency: string;
  marketCurrency?: string | null;
  periodType?: FundamentalPeriodType;
  marketCap?: number | null;
  enterpriseValue?: number | null;
}

export default function CashFlowCard({
  history,
  medians,
  currency,
  marketCurrency,
  periodType = "annual",
  marketCap,
  enterpriseValue,
}: CashFlowCardProps) {
  const latest = history.length > 0 ? history[history.length - 1] : null;
  const previous = history.length > 1 ? history[history.length - 2] : null;

  const ocf = latest?.operatingCashFlow ?? null;
  const capex = latest?.capex ?? null;
  const fcf = latest?.freeCashFlow ?? null;
  const conversion = latest?.cashConversion ?? null;
  const operatingConversion = latest?.operatingCashConversion ?? null;
  const capexCov = latest?.capexCoverage ?? null;
  const fcfPerShare = latest?.fcfPerShare ?? null;

  const sameCurrency = isSameCurrency(marketCurrency, currency);
  const canComputeAnnualYield = periodType !== "quarterly" && sameCurrency;

  const fcfYield =
    canComputeAnnualYield && fcf != null && marketCap != null && marketCap > 0
      ? (fcf / marketCap) * 100
      : null;

  const fcfToEv =
    canComputeAnnualYield && fcf != null && enterpriseValue != null && enterpriseValue > 0
      ? (fcf / enterpriseValue) * 100
      : null;

  const dividends = latest?.dividendsPaid ?? null;
  const repurchases = latest?.repurchases ?? null;
  const totalShareholderReturn =
    dividends != null || repurchases != null
      ? (dividends ?? 0) + (repurchases ?? 0)
      : null;

  const shareCountChangePct =
    latest?.dilutedShares != null &&
    previous?.dilutedShares != null &&
    previous.dilutedShares > 0
      ? ((latest.dilutedShares - previous.dilutedShares) / previous.dilutedShares) * 100
      : null;

  const hasShareholderSummary =
    totalShareholderReturn != null || shareCountChangePct != null;

  return (
    <div className="space-y-4">
      <CapexChart history={history} currency={currency} />

      <section
        aria-label="Flujo de caja, CapEx y conversión"
        className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            <Coins className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white truncate">
              Flujo de caja, CapEx y conversión
            </h2>
          </div>
          <span className="text-xs text-zinc-400 font-mono tabular-nums shrink-0">
            {latest?.period || "Reciente"}
          </span>
        </div>

        {/* 3 columnas planas: OCF, CapEx, FCF */}
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] border-b border-white/[0.06] pb-3 sm:pb-4">
          <div className="py-2.5 sm:py-0 sm:pr-4">
            <span className="text-xs text-zinc-400 block">
              Flujo de caja operativo
            </span>
            <span
              className={`mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums ${
                ocf != null && ocf < 0 ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {formatCompactCurrencyEs(ocf, currency, 2)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              Caja neta generada por la operación
            </span>
          </div>

          <div className="py-2.5 sm:py-0 sm:px-4">
            <span className="text-xs text-zinc-400 block">
              CapEx (inversión en capital)
            </span>
            <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-amber-400">
              {formatCompactCurrencyEs(capex, currency, 2)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              Desembolso publicado en activos fijos
            </span>
          </div>

          <div className="py-2.5 sm:py-0 sm:pl-4">
            <span className="text-xs text-sky-300 font-medium block">
              Flujo libre de caja (FCF)
            </span>
            <span
              className={`mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums ${
                fcf != null && fcf < 0 ? "text-rose-400" : "text-sky-300"
              }`}
            >
              {formatCompactCurrencyEs(fcf, currency, 2)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              Flujo operativo menos CapEx
            </span>
          </div>
        </div>

        {/* Calidad de caja y rendimiento (rejilla hairline 2x2 / 4 cols) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 border-b border-white/[0.06] pb-4">
          <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
            <span className="text-xs text-zinc-400 block">
              FCF / beneficio neto
            </span>
            <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
              {formatPercentEs(conversion, 1)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              OCF / beneficio:{" "}
              <span className="font-mono tabular-nums text-zinc-300">
                {formatPercentEs(operatingConversion, 1)}
              </span>
            </span>
          </div>

          <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
            <span className="text-xs text-zinc-400 block">
              Cobertura del CapEx
            </span>
            <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
              {formatMultipleEs(capexCov, 1)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              {medians.capexCoverage != null
                ? `Mediana: ${formatMultipleEs(medians.capexCoverage, 1)}`
                : "OCF sobre inversión"}
            </span>
          </div>

          <div className="sm:pr-3 sm:border-r sm:border-white/[0.06]">
            <span className="text-xs text-zinc-400 block">FCF Yield</span>
            <span
              className={`mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums ${
                fcfYield != null && fcfYield < 0 ? "text-rose-400" : "text-sky-300"
              }`}
            >
              {formatPercentEs(fcfYield, 2)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              {fcfToEv != null
                ? `FCF / EV: ${formatPercentEs(fcfToEv, 2)}`
                : "FCF / capitalización"}
            </span>
          </div>

          <div>
            <span className="text-xs text-zinc-400 block">FCF por acción</span>
            <span className="mt-1 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
              {formatPriceEs(fcfPerShare, currency, 2)}
            </span>
            <span className="mt-0.5 block text-[11px] text-zinc-400">
              Flujo libre por título
            </span>
          </div>
        </div>

        {/* Resumen compacto de retorno al accionista y dilución */}
        {hasShareholderSummary && (
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-zinc-300 border-b border-white/[0.06] pb-3.5">
            <span className="text-zinc-400 font-medium">
              Asignación al accionista ({latest?.period || "Reciente"})
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {dividends != null && (
                <span>
                  <span className="text-zinc-400">Dividendos: </span>
                  <span className="font-mono tabular-nums text-white">
                    {formatCompactCurrencyEs(dividends, currency, 2)}
                  </span>
                </span>
              )}
              {repurchases != null && (
                <span>
                  <span className="text-zinc-400">Recompras: </span>
                  <span className="font-mono tabular-nums text-white">
                    {formatCompactCurrencyEs(repurchases, currency, 2)}
                  </span>
                </span>
              )}
              {shareCountChangePct != null && (
                <span>
                  <span className="text-zinc-400">Var. acciones diluidas: </span>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      shareCountChangePct <= 0 ? "text-emerald-400" : "text-amber-300"
                    }`}
                  >
                    {formatPercentEs(shareCountChangePct, 1, true)}
                  </span>
                </span>
              )}
            </div>
          </div>
        )}

        {/* Tabla histórica desplegable */}
        <details className="text-xs text-zinc-400">
          <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
            Flujos, asignación de capital y cobertura histórica
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap text-right border-collapse">
              <caption className="text-left text-[11px] text-zinc-400 pb-2">
                Datos publicados y ratios calculados · {currency}
              </caption>
              <thead>
                <tr className="border-b border-white/[0.07] text-zinc-400">
                  <th className="py-2 pr-3 text-left font-medium">Período</th>
                  {[
                    "Flujo operativo",
                    "Inversión",
                    "Financiación",
                    "OCF / beneficio",
                    "FCF / beneficio",
                    "Dividendos",
                    "Recompras",
                    "Dividendos / FCF",
                    "Acciones diluidas",
                  ].map((label) => (
                    <th className="py-2 px-2 font-medium" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {history.map((p) => {
                  const divPayoutFcf =
                    p.dividendsPaid != null &&
                    p.freeCashFlow != null &&
                    p.freeCashFlow > 0
                      ? (p.dividendsPaid / p.freeCashFlow) * 100
                      : null;
                  return (
                    <tr key={p.date}>
                      <th className="py-2 pr-3 text-left font-normal font-mono tabular-nums text-zinc-300">
                        {p.period}
                      </th>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatCompactCurrencyEs(p.operatingCashFlow, currency, 2)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatCompactCurrencyEs(p.investingCashFlow, currency, 2)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatCompactCurrencyEs(p.financingCashFlow, currency, 2)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(p.operatingCashConversion, 1)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(p.cashConversion, 1)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatCompactCurrencyEs(p.dividendsPaid, currency, 2)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatCompactCurrencyEs(p.repurchases, currency, 2)}
                      </td>
                      <td className="py-2 px-2 font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(divPayoutFcf, 1)}
                      </td>
                      <td className="py-2 pl-2 font-mono tabular-nums text-zinc-300">
                        {formatDecimalEs(p.dilutedShares, 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-[11px] text-zinc-400 leading-relaxed">
            Los flujos de inversión y financiación conservan su signo; dividendos y recompras muestran desembolsos positivos. Las acciones corresponden a medias diluidas del período. La conversión requiere beneficio neto positivo.
          </p>
        </details>
      </section>
    </div>
  );
}
