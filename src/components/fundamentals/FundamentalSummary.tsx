"use client";

import { ArrowUpRight } from "lucide-react";
import type {
  CompanyProfile,
  FundamentalHistoryPoint,
  FundamentalPeriodType,
  FundamentalSubmenuTab,
  ValuationSummary,
} from "@/types/fundamentals";
import { formatMultipleEs, formatPercentEs, isSameCurrency } from "@/lib/fundamentalFormat";

interface FundamentalSummaryProps {
  history: FundamentalHistoryPoint[];
  profile?: CompanyProfile | null;
  valuation?: ValuationSummary | null;
  periodType?: FundamentalPeriodType;
  onNavigate: (tab: FundamentalSubmenuTab) => void;
}

interface SummaryMetricCell {
  id: string;
  question: string;
  label: string;
  value: string;
  tone?: "default" | "positive" | "negative";
  detail: string;
  tab: FundamentalSubmenuTab;
}

export default function FundamentalSummary({
  history,
  profile,
  valuation,
  periodType = "annual",
  onNavigate,
}: FundamentalSummaryProps) {
  const latest = history.at(-1);
  if (!latest) {
    return (
      <section className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5">
        <p className="text-xs sm:text-sm font-sans text-zinc-400">
          Sin cuentas publicadas suficientes para resumir esta empresa.
        </p>
      </section>
    );
  }

  const cashToProfit =
    latest.operatingCashFlow != null &&
    latest.netIncome != null &&
    latest.netIncome > 0
      ? (latest.operatingCashFlow / latest.netIncome) * 100
      : null;

  const sameCurrency = isSameCurrency(profile?.currency, profile?.financialCurrency);

  const fcfYield =
    periodType !== "quarterly" &&
    sameCurrency &&
    latest.freeCashFlow != null &&
    profile?.marketCap != null &&
    profile.marketCap > 0
      ? (latest.freeCashFlow / profile.marketCap) * 100
      : null;

  const hasForwardPE = valuation?.forwardPE != null;
  const primaryPE = hasForwardPE ? valuation?.forwardPE : valuation?.trailingPE;
  const valuationDetail = hasForwardPE
    ? valuation?.trailingPE != null
      ? `PER actual: ${formatMultipleEs(valuation.trailingPE, 1)}`
      : "Múltiplo estimado a 12 meses"
    : valuation?.enterpriseToEbitda != null
      ? `EV / EBITDA: ${formatMultipleEs(valuation.enterpriseToEbitda, 1)}`
      : "Múltiplo sobre beneficio publicado";

  const hasRoic = latest.roic != null;
  const capitalReturnValue = hasRoic
    ? formatPercentEs(latest.roic, 1)
    : formatPercentEs(fcfYield, 1);
  const capitalReturnLabel = hasRoic
    ? "ROIC"
    : fcfYield != null
      ? "FCF Yield"
      : "ROIC / FCF Yield";
  const capitalReturnDetail = hasRoic
    ? fcfYield != null
      ? `FCF Yield sobre capitalización: ${formatPercentEs(fcfYield, 1)}`
      : "Retorno sobre capital invertido"
    : fcfYield != null
      ? "Flujo libre de caja sobre capitalización"
      : "Sin datos suficientes de capital invertido";

  const cells: SummaryMetricCell[] = [
    {
      id: "growth",
      question: "¿Crece el negocio?",
      label: "Ingresos interanuales",
      value: formatPercentEs(latest.revenueYoY, 1, true),
      tone:
        latest.revenueYoY != null
          ? latest.revenueYoY > 0
            ? "positive"
            : latest.revenueYoY < 0
              ? "negative"
              : "default"
          : "default",
      detail: `Beneficio neto: ${formatPercentEs(latest.netIncomeYoY, 1, true)}`,
      tab: "business",
    },
    {
      id: "profitability",
      question: "¿Crece de forma rentable?",
      label: "Margen operativo",
      value: formatPercentEs(latest.operatingMargin, 1),
      tone:
        latest.operatingMargin != null && latest.operatingMargin < 0
          ? "negative"
          : "default",
      detail: `Margen neto: ${formatPercentEs(latest.netMargin, 1)}`,
      tab: "business",
    },
    {
      id: "cash",
      question: "¿El beneficio se convierte en caja?",
      label: "Flujo operativo / beneficio",
      value: formatPercentEs(cashToProfit, 0),
      tone:
        cashToProfit != null && cashToProfit < 0 ? "negative" : "default",
      detail: "Antes de CapEx · solo interpretable con beneficio positivo",
      tab: "strength",
    },
    {
      id: "debt",
      question: "¿Cómo está su deuda?",
      label: "Deuda neta / EBITDA",
      value: formatMultipleEs(latest.netDebtToEbitda, 1),
      tone:
        latest.netDebt != null && latest.netDebt < 0 ? "positive" : "default",
      detail:
        latest.netDebt != null && latest.netDebt < 0
          ? "Caja neta positiva sobre deuda total"
          : "Ratio de cuentas anuales o TTM",
      tab: "strength",
    },
    {
      id: "valuation",
      question: "¿A qué múltiplo cotiza?",
      label: hasForwardPE ? "Forward PER" : "PER actual",
      value: formatMultipleEs(primaryPE, 1),
      tone: "default",
      detail: valuationDetail,
      tab: "valuation",
    },
    {
      id: "capital",
      question: "¿Cuánto rinde el capital?",
      label: capitalReturnLabel,
      value: capitalReturnValue,
      tone:
        (hasRoic ? latest.roic : fcfYield) != null &&
        ((hasRoic ? latest.roic : fcfYield) as number) < 0
          ? "negative"
          : "default",
      detail: capitalReturnDetail,
      tab: "strength",
    },
  ];

  const previous = history.at(-2);
  const observations: string[] = [];
  if (
    previous &&
    latest.netIncome != null &&
    previous.netIncome != null &&
    latest.operatingCashFlow != null &&
    previous.operatingCashFlow != null &&
    latest.netIncome > previous.netIncome &&
    latest.operatingCashFlow < previous.operatingCashFlow
  ) {
    observations.push(
      "El beneficio sube respecto al período anterior, pero el flujo operativo baja."
    );
  }
  if (
    previous &&
    latest.operatingMargin != null &&
    previous.operatingMargin != null &&
    latest.operatingMargin < previous.operatingMargin
  ) {
    observations.push(
      "El margen operativo es inferior al del período anterior."
    );
  }
  if (latest.freeCashFlow != null && latest.freeCashFlow < 0) {
    observations.push(
      "El flujo libre de caja del último período es negativo; revisa inversión y circulante."
    );
  }
  if (observations.length < 3 && latest.netDebt != null && latest.netDebt < 0) {
    observations.push(
      "La caja e inversiones a corto plazo superan la deuda total publicada."
    );
  }

  return (
    <section
      aria-label="Resumen de fundamentales"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/[0.06] flex items-baseline justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-sm font-sans font-semibold text-white">
            Radiografía fundamental
          </h2>
          <p className="mt-0.5 text-[11px] font-sans text-zinc-400">
            Lectura descriptiva de las cuentas; pulsa cualquier bloque para ver el desglose.
          </p>
        </div>
        <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
          Período {latest.period}
        </span>
      </div>

      {/* Rejilla editorial 2x3 sin card-in-card */}
      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y divide-white/[0.06] sm:divide-y-0">
        {cells.map((cell, idx) => {
          const isRightCol = idx % 2 === 1;
          const isNotFirstRow = idx >= 2;
          const valueColor =
            cell.tone === "positive"
              ? "text-emerald-400"
              : cell.tone === "negative"
                ? "text-rose-400"
                : "text-white";

          return (
            <button
              key={cell.id}
              type="button"
              onClick={() => onNavigate(cell.tab)}
              className={`group text-left p-4 sm:p-5 flex flex-col justify-between gap-2.5 hover:bg-white/[0.03] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70 ${
                isRightCol ? "sm:border-l sm:border-white/[0.06]" : ""
              } ${isNotFirstRow ? "sm:border-t sm:border-white/[0.06]" : ""}`}
            >
              <div className="flex items-start justify-between gap-2 w-full">
                <div>
                  <span className="block text-xs font-sans font-medium text-zinc-200">
                    {cell.question}
                  </span>
                  <span className="block text-[11px] font-sans text-zinc-400 mt-0.5">
                    {cell.label}
                  </span>
                </div>
                <ArrowUpRight
                  aria-hidden="true"
                  className="w-4 h-4 text-zinc-400 group-hover:text-sky-400 transition-colors shrink-0 mt-0.5"
                />
              </div>

              <div className="space-y-1">
                <div
                  className={`text-xl sm:text-2xl font-mono font-semibold tabular-nums tracking-tight ${valueColor}`}
                >
                  {cell.value}
                </div>
                <p className="text-[11px] font-sans text-zinc-400 leading-relaxed">
                  {cell.detail}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Notas y guía metodológica separadas por divisores hairline */}
      <div className="border-t border-white/[0.06] divide-y divide-white/[0.06]">
        {observations.length > 0 && (
          <details className="px-4 sm:px-5 py-3 text-xs font-sans text-zinc-400">
            <summary className="cursor-pointer text-zinc-200 hover:text-white transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded">
              Qué revisar ·{" "}
              <span className="font-mono tabular-nums">
                {Math.min(observations.length, 3)}
              </span>
            </summary>
            <ul className="mt-2.5 list-disc pl-4 space-y-1.5 text-zinc-300 leading-relaxed">
              {observations.slice(0, 3).map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-zinc-400">
              Observaciones calculadas, no recomendaciones. La comparación entre
              períodos consecutivos puede verse afectada por estacionalidad.
            </p>
          </details>
        )}

        <details className="px-4 sm:px-5 py-3 text-xs font-sans text-zinc-400">
          <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded">
            Cómo leer estos datos
          </summary>
          <p className="mt-2 leading-relaxed text-[11px] text-zinc-400">
            Anual muestra ejercicios fiscales; Trimestral, cada trimestre; TTM
            suma los últimos cuatro trimestres completos. No mezcles esos
            períodos al comparar. «—» indica que falta información o que el
            ratio no es interpretable. Las previsiones son estimaciones, no
            resultados publicados.
          </p>
        </details>
      </div>
    </section>
  );
}
