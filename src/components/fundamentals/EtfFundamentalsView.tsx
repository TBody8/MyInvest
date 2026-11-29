"use client";

import { Layers, ExternalLink } from "lucide-react";
import type { CompanyProfile } from "@/types/fundamentals";
import {
  formatCompactCurrencyEs,
  formatPercentEs,
} from "@/lib/fundamentalFormat";
import TechnicalEntryCard from "./TechnicalEntryCard";
import MarketRiskCard from "./MarketRiskCard";
import InvestmentThesis from "./InvestmentThesis";

interface EtfFundamentalsViewProps {
  ticker: string;
  profile: CompanyProfile;
  onOpenTechnicalChart: () => void;
  onThesisDirtyChange: (dirty: boolean) => void;
}

export default function EtfFundamentalsView({
  ticker,
  profile,
  onOpenTechnicalChart,
  onThesisDirtyChange,
}: EtfFundamentalsViewProps) {
  const etf = profile.etfProfile;

  return (
    <div className="space-y-4 font-sans">
      {/* 1. Perfil estructural del ETF */}
      <section
        aria-label="Perfil del ETF"
        className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Ficha de ETF · El Suelo</h2>
            </div>
            <p className="text-xs text-zinc-400">
              Los ETFs no publican balance empresarial; aquí tienes sus métricas clave de fondo, rentabilidad y riesgo.
            </p>
          </div>
          {profile.website && (
            <a
              href={profile.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-sky-300 hover:text-sky-200 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded"
            >
              <span>Web del fondo</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 sm:divide-x divide-white/[0.06]">
          <div className="py-2.5 sm:py-1 pr-3">
            <div className="text-[11px] text-zinc-400">Gastos (TER)</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-zinc-100">
              {etf?.expenseRatio != null ? formatPercentEs(etf.expenseRatio, 2) : "—"}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5">Comisión anual</div>
          </div>

          <div className="py-2.5 sm:py-1 pl-3 sm:px-3">
            <div className="text-[11px] text-zinc-400">Patrimonio (AUM)</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-zinc-100">
              {formatCompactCurrencyEs(etf?.totalAssets ?? profile.marketCap, profile.currency)}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5 truncate">
              {etf?.fundFamily || "Gestora no indicada"}
            </div>
          </div>

          <div className="py-2.5 sm:py-1 pr-3 sm:px-3 border-t border-white/[0.06] sm:border-t-0">
            <div className="text-[11px] text-zinc-400">Distribución / Yield</div>
            <div className="mt-1 text-lg font-mono font-semibold tabular-nums text-zinc-100">
              {etf?.yieldPct != null ? formatPercentEs(etf.yieldPct, 2) : "—"}
            </div>
            <div className="text-[11px] text-zinc-400 mt-0.5">Rentabilidad anual</div>
          </div>

          <div className="py-2.5 sm:py-1 pl-3 border-t border-white/[0.06] sm:border-t-0">
            <div className="text-[11px] text-zinc-400">Categoría</div>
            <div className="mt-1 text-sm font-medium text-zinc-100 break-words">
              {etf?.category || (profile.industry !== "N/D" ? profile.industry : "Fondo indexado")}
            </div>
            <div className="text-[11px] text-zinc-400 font-mono mt-0.5">
              Divisa: {profile.currency || "N/D"}
            </div>
          </div>
        </div>

        {profile.businessDescription && (
          <p className="text-xs text-zinc-300 leading-relaxed pt-3 border-t border-white/[0.06]">
            {profile.businessDescription}
          </p>
        )}
      </section>

      {/* 2. Rentabilidades 1M/6M/1A y Contexto técnico de entrada */}
      <TechnicalEntryCard
        ticker={ticker}
        currency={profile.currency}
        showReturns
        onOpenTechnicalChart={onOpenTechnicalChart}
      />

      {/* 3. Riesgo de mercado (Volatilidad 1A + Beta real vs S&P 500) */}
      <MarketRiskCard ticker={ticker} />

      {/* 4. Mi tesis del ETF (sincronizada en SQLite) */}
      <InvestmentThesis
        key={ticker}
        symbol={ticker}
        onDirtyChange={onThesisDirtyChange}
      />
    </div>
  );
}
