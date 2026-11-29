"use client";

import { ArrowUpRight, ArrowDownRight } from "lucide-react";
import { formatEur, formatPct } from "@/lib/utils";
import AnimatedNumber from "@/components/ui/AnimatedNumber";

interface KpiHeaderProps {
  profitLabel?: string;
  investedLabel?: string;
  summary?: {
    totalValue: number;
    totalInvested: number;
    realProfit: number;
    realProfitPct: number;
    dailyChange: {
      amount: number | null;
      pct: number | null;
    };
  };
}

export default function KpiHeader({ summary, profitLabel = "Beneficio real", investedLabel = "Total invertido" }: KpiHeaderProps) {
  const realProfit = summary?.realProfit ?? 0;
  const realProfitPct = summary?.realProfitPct ?? 0;
  const totalInvested = summary?.totalInvested ?? 0;
  const totalValue = summary?.totalValue ?? 0;
  const dailyAmount = summary?.dailyChange?.amount;
  const dailyPct = summary?.dailyChange?.pct;

  const isPositive = realProfit >= 0;
  const isDailyPositive = dailyAmount != null && dailyAmount >= 0;

  return (
    <section className="relative pt-2 pb-1">
      {/* Halo ambiental ultra-sutil detrás del KPI principal */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-6 -left-8 w-64 h-32 rounded-full blur-3xl transition-colors duration-500 ${
          isPositive ? "bg-emerald-400/[0.04]" : "bg-rose-400/[0.04]"
        }`}
      />

      <div className="relative">
        {/* Etiqueta sutil */}
        <div className="text-[11px] font-mono tracking-wider uppercase text-zinc-400 mb-1">
          {profitLabel}
        </div>

        {/* Cifra Héroe de Beneficio Real */}
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2
            className={`text-3xl sm:text-4xl font-bold font-mono tracking-tight tabular-nums ${
              isPositive ? "text-profit" : "text-loss"
            }`}
          >
            <AnimatedNumber value={realProfit} format={(n) => formatEur(n, true)} />
          </h2>
          <span
            className={`text-sm sm:text-base font-semibold font-mono tabular-nums ${
              isPositive ? "text-profit/90" : "text-loss/90"
            }`}
          >
            <AnimatedNumber value={realProfitPct} format={(n) => formatPct(n, true)} />
          </span>
        </div>

        {/* Cápsula diaria estilizada */}
        <div className="mt-2 flex items-center gap-2">
          <div className="inline-flex items-center gap-1 font-mono px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] transition-colors">
            {dailyAmount == null ? null : isDailyPositive ? (
              <ArrowUpRight className="w-3 h-3 text-emerald-400 shrink-0" />
            ) : (
              <ArrowDownRight className="w-3 h-3 text-rose-400 shrink-0" />
            )}
            <span
              className={`font-semibold tabular-nums ${
                dailyAmount == null ? "text-zinc-400" : isDailyPositive ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {dailyAmount == null || dailyPct == null ? "N/D" : `${formatEur(dailyAmount, true)} (${formatPct(dailyPct, true)})`}
            </span>
            <span className="text-zinc-400 text-[10px]">hoy</span>
          </div>
        </div>

        {/* Bloque limpio de Valor de Cartera y Total Invertido (claros, legibles y bien contrastados) */}
        <div className="grid grid-cols-2 gap-4 mt-3 pt-3 border-t border-white/[0.06] max-w-sm font-mono">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-0.5">
              Valor Cartera
            </div>
            <div className="text-base sm:text-lg font-bold text-zinc-100 tabular-nums">
              <AnimatedNumber value={totalValue} format={(n) => formatEur(n)} />
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-0.5">
              {investedLabel}
            </div>
            <div className="text-base sm:text-lg font-bold text-zinc-300 tabular-nums">
              <AnimatedNumber value={totalInvested} format={(n) => formatEur(n)} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
