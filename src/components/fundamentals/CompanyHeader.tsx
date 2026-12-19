"use client";

import { useEffect, useState } from "react";
import {
  TrendingUp,
  TrendingDown,
  CandlestickChart,
  Sparkles,
  Loader2,
  Briefcase,
  Calendar,
  ExternalLink,
} from "lucide-react";
import { getTrading212InstrumentUrl } from "@/lib/trading212Links";
import {
  CompanyProfile,
  FundamentalPeriodType,
  FundamentalSubmenuTab,
} from "@/types/fundamentals";
import type { T212Position } from "@/types/trading212";
import {
  formatCompactCurrencyEs,
  formatPercentEs,
  formatPriceEs,
} from "@/lib/fundamentalFormat";

interface CompanyHeaderProps {
  profile: CompanyProfile;
  periodType: FundamentalPeriodType;
  onChangePeriod: (period: FundamentalPeriodType) => void;
  activeTab?: FundamentalSubmenuTab;
  isEtf?: boolean;
  portfolioPosition?: T212Position | null;
  onOpenTechnicalChart?: () => void;
  onOpenAnalyst?: () => void;
  analystBusy?: boolean;
  analystOpen?: boolean;
}

const PERIOD_OPTIONS: { id: FundamentalPeriodType; label: string }[] = [
  { id: "annual", label: "Anual" },
  { id: "quarterly", label: "Trimestral" },
  { id: "ttm", label: "TTM" },
];

export default function CompanyHeader({
  profile,
  periodType,
  onChangePeriod,
  activeTab,
  isEtf = false,
  portfolioPosition,
  onOpenTechnicalChart,
  onOpenAnalyst,
  analystBusy,
  analystOpen,
}: CompanyHeaderProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [profile.ticker, profile.logoUrl]);

  const isPositive = (profile.changePercent ?? 0) >= 0;
  const isValuationTab = activeTab === "valuation";
  const hasMarketMeta =
    profile.marketCap != null ||
    profile.enterpriseValue != null ||
    !!portfolioPosition;

  return (
    <header className="rounded-xl bg-[#0e131f]/70 border border-white/[0.07] p-4 sm:p-5 space-y-3.5">
      {/* 1. Fila principal: en móvil apila identidad arriba y precio/acciones debajo; en desktop una sola fila */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/[0.08] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
            {!imgError && profile.logoUrl ? (
              <img
                src={profile.logoUrl}
                alt={profile.name}
                className="w-full h-full object-contain"
                onError={() => setImgError(true)}
              />
            ) : (
              <span className="font-mono font-semibold text-xs text-sky-300">
                {profile.ticker.slice(0, 3)}
              </span>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-sans font-semibold text-white tracking-tight break-words">
                {profile.name}
              </h1>
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.05] text-sky-300 font-mono font-medium border border-white/[0.08] tabular-nums shrink-0">
                {profile.ticker}
              </span>
            </div>

            <div className="flex items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 font-sans mt-1 flex-wrap">
              {profile.sector && profile.sector !== "N/D" && (
                <span>{profile.sector}</span>
              )}
              {profile.industry && profile.industry !== "N/D" && (
                <span className="text-zinc-300">{profile.industry}</span>
              )}
              {profile.country && profile.country !== "N/D" && (
                <span>{profile.country}</span>
              )}
              {!isEtf && profile.nextEarningsDate && (() => {
                const parsed = new Date(`${profile.nextEarningsDate}T12:00:00Z`);
                if (Number.isNaN(parsed.getTime())) return null;
                const todayUtc = new Date();
                todayUtc.setUTCHours(12, 0, 0, 0);
                const diffDays = Math.round((parsed.getTime() - todayUtc.getTime()) / 86_400_000);
                if (diffDays < -1) return null;
                const dateLabel = new Intl.DateTimeFormat("es-ES", {
                  day: "numeric",
                  month: "short",
                  timeZone: "UTC",
                }).format(parsed);
                const relLabel =
                  diffDays <= 0 ? "hoy" : diffDays === 1 ? "mañana" : `en ${diffDays}d`;
                const isSoon = diffDays <= 7;
                return (
                  <span
                    title={`Próxima presentación de resultados${profile.nextEarningsEstimated ? " (fecha estimada)" : ""}: ${profile.nextEarningsDate}`}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-mono tabular-nums whitespace-nowrap ${
                      isSoon
                        ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                        : "border-white/[0.08] bg-white/[0.04] text-zinc-300"
                    }`}
                  >
                    <Calendar className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
                    <span>
                      Resultados: {dateLabel} · {relLabel}
                    </span>
                  </span>
                );
              })()}
            </div>
          </div>
        </div>

        {/* Cotización y botones de acción */}
        <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto sm:shrink-0 pt-2.5 sm:pt-0 border-t border-white/[0.06] sm:border-t-0">
          {profile.currentPrice != null && (
            <div className="text-left sm:text-right sm:pr-1">
              <div className="text-lg font-mono font-semibold text-white tabular-nums leading-tight">
                {formatPriceEs(profile.currentPrice, profile.currency)}
              </div>
              {profile.changePercent != null && (
                <div
                  className={`text-xs font-mono font-medium tabular-nums flex items-center sm:justify-end gap-1 mt-0.5 ${
                    isPositive ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {isPositive ? (
                    <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{formatPercentEs(profile.changePercent, 2, true)}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">

          <a
            href={getTrading212InstrumentUrl(profile.ticker)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Abrir ${profile.ticker} en Trading 212`}
            title={`Abrir ${profile.ticker} en Trading 212`}
            className="h-9 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-sky-400/35 text-zinc-200 hover:text-white inline-flex items-center gap-1.5 text-[11px] font-mono font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <span>T212</span>
            <ExternalLink className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
          </a>

          {onOpenTechnicalChart && (
            <button
              type="button"
              onClick={onOpenTechnicalChart}
              aria-label="Abrir gráfico técnico"
              title="Abrir gráfico técnico con velas japonesas"
              className="h-9 w-9 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/[0.16] text-zinc-300 hover:text-white flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              <CandlestickChart className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          {onOpenAnalyst && !isEtf && (
            <button
              type="button"
              onClick={onOpenAnalyst}
              aria-label="Analizar empresa con IA"
              aria-haspopup="dialog"
              aria-expanded={!!analystOpen}
              aria-busy={!!analystBusy}
              title="Segunda lectura con IA · al pulsar se envían los datos financieros a Gemini"
              className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                analystOpen
                  ? "bg-sky-500/15 border-sky-400/40 text-sky-200"
                  : "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] hover:border-sky-400/30 text-zinc-200 hover:text-white"
              }`}
            >
              {analystBusy ? (
                <Loader2
                  aria-hidden="true"
                  className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none text-sky-300"
                />
              ) : (
                <Sparkles
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-sky-300"
                />
              )}
              <span className="hidden sm:inline">Analista IA</span>
              <span className="sm:hidden text-[11px]">IA</span>
            </button>
          )}
          </div>
        </div>
      </div>

      {/* 2. Metadatos de capitalización y posición en cartera + selector de período */}
      <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center flex-wrap gap-x-4 gap-y-1.5 text-xs">
          {hasMarketMeta ? (
            <>
              {profile.marketCap != null && (
                <div className="flex items-baseline gap-1.5">
                  <span className="font-sans text-[11px] text-zinc-400">
                    Cap. bursátil
                  </span>
                  <span className="font-mono font-medium text-zinc-100 tabular-nums">
                    {formatCompactCurrencyEs(profile.marketCap, profile.currency)}
                  </span>
                </div>
              )}

              {profile.enterpriseValue != null && (
                <div className="flex items-baseline gap-1.5">
                  <span className="font-sans text-[11px] text-zinc-400">
                    Valor empresa
                  </span>
                  <span className="font-mono font-medium text-zinc-100 tabular-nums">
                    {formatCompactCurrencyEs(
                      profile.enterpriseValue,
                      profile.currency
                    )}
                  </span>
                </div>
              )}

              {portfolioPosition && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-sans text-emerald-300">
                  <Briefcase className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    En cartera
                    {portfolioPosition.weightPct != null && (
                      <>
                        {" "}
                        ·{" "}
                        <span className="font-mono tabular-nums">
                          {formatPercentEs(portfolioPosition.weightPct, 1)}
                        </span>
                      </>
                    )}
                  </span>
                </span>
              )}
            </>
          ) : (
            <span className="font-sans text-[11px] text-zinc-400">
              Período de cuentas
            </span>
          )}
        </div>

        {isEtf ? (
          <span className="text-[11px] font-sans text-sky-300/90 ml-auto">
            Ficha de ETF
          </span>
        ) : (
          <div className="flex items-center gap-2.5 ml-auto">
            {isValuationTab && (
              <span className="text-[11px] font-sans text-zinc-400">
                Múltiplos anuales
              </span>
            )}

            <div
              role="group"
              aria-label="Período de análisis"
              className={`inline-flex items-center p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.07] transition-opacity ${
                isValuationTab ? "opacity-55" : ""
              }`}
            >
              {PERIOD_OPTIONS.map((option) => {
                const isActive = periodType === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onChangePeriod(option.id)}
                    className={`px-2.5 py-1 rounded-md text-xs font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                      isActive
                        ? "bg-white/[0.1] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
