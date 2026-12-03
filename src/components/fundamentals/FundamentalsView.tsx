"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, RefreshCw, Search, ChevronDown } from "lucide-react";
import TickerSearchBar from "./TickerSearchBar";
import CompanyHeader from "./CompanyHeader";
import SubmenuTabs from "./SubmenuTabs";
import GrowthChart from "./GrowthChart";
import MarginsChart from "./MarginsChart";
import CashFlowCard from "./CashFlowCard";
import BalanceDebtCard from "./BalanceDebtCard";
import ValuationCard from "./ValuationCard";
import CompanyNews from "./CompanyNews";
import InsiderTradingChart from "./InsiderTradingChart";
import InstitutionalOwnership from "./InstitutionalOwnership";
import FundamentalSummary from "./FundamentalSummary";
import IndustryComparison from "./IndustryComparison";
import BusinessOverview from "./BusinessOverview";
import MarketRiskCard from "./MarketRiskCard";
import InvestmentThesis from "./InvestmentThesis";
import TechnicalEntryCard from "./TechnicalEntryCard";
import ShareholderReturnCard from "./ShareholderReturnCard";
import EtfFundamentalsView from "./EtfFundamentalsView";
import AnalystConsensusCard from "./AnalystConsensusCard";
import MetricCompareModal, { type ComparableMetricKey } from "./MetricCompareModal";
import FundamentalAnalyst, {
  type FundamentalAnalystHandle,
} from "./FundamentalAnalyst";
import {
  HeaderAndTabsSkeleton,
  ValuationSkeleton,
} from "./FundamentalsSkeleton";
import { T212Position } from "@/types/trading212";
import {
  CompanyFundamentalsData,
  CompanyProfile,
  FundamentalPeriodType,
  FundamentalSubmenuTab,
} from "@/types/fundamentals";
import { cleanTicker, isETF } from "@/lib/utils";
import {
  formatPercentEs,
  formatShortDateEs,
} from "@/lib/fundamentalFormat";

const AssetDetailDrawer = dynamic(
  () => import("@/components/dashboard/AssetDetailDrawer"),
  { ssr: false }
);

const POPULAR_TICKERS = ["NVDA", "AAPL", "MSFT", "AMZN", "ITX.MC"];

interface FundamentalsViewProps {
  initialTicker?: string | null;
  portfolioPositions?: T212Position[];
}

function normalizeTickerBase(ticker: string): string {
  return cleanTicker(ticker).split(".")[0].toUpperCase();
}

export default function FundamentalsView({
  initialTicker = null,
  portfolioPositions = [],
}: FundamentalsViewProps) {
  const [selectedTicker, setSelectedTicker] = useState<string | null>(
    initialTicker
  );
  const [pendingTicker, setPendingTicker] = useState<string | null>(null);
  const [periodType, setPeriodType] = useState<FundamentalPeriodType>("annual");
  const [activeTab, setActiveTab] = useState<FundamentalSubmenuTab>("summary");
  const [isTechnicalDrawerOpen, setIsTechnicalDrawerOpen] = useState(false);
  const [compareConfig, setCompareConfig] = useState<{
    metricKey: ComparableMetricKey;
    label: string;
    unit: "currency" | "percent" | "multiple";
  } | null>(null);
  const [stableProfile, setStableProfile] = useState<CompanyProfile | null>(
    null
  );
  const [thesisDirty, setThesisDirty] = useState(false);
  const analystRef = useRef<FundamentalAnalystHandle>(null);
  const [analystState, setAnalystState] = useState({
    open: false,
    busy: false,
  });

  const handleAnalystStateChange = useCallback(
    (next: { open: boolean; busy: boolean }) => {
      setAnalystState((prev) =>
        prev.open === next.open && prev.busy === next.busy ? prev : next
      );
    },
    []
  );

  const commitSelectCompany = useCallback((ticker: string) => {
    setPendingTicker(null);
    setThesisDirty(false);
    setStableProfile(null);
    setSelectedTicker(ticker);
  }, []);

  const selectCompany = useCallback(
    (ticker: string) => {
      if (ticker === selectedTicker) return;
      if (thesisDirty) {
        setPendingTicker(ticker);
        return;
      }
      commitSelectCompany(ticker);
    },
    [selectedTicker, thesisDirty, commitSelectCompany]
  );

  // Sincronizar ticker si viene seleccionado desde otra sección (ej. Radar Sectorial)
  useEffect(() => {
    if (initialTicker) {
      setPendingTicker(null);
      setStableProfile(null);
      setSelectedTicker(initialTicker);
    }
  }, [initialTicker]);

  // Acciones y ETFs de la cartera por separado, ordenados por peso, máx. 8 cada grupo
  const { portfolioStocks, portfolioEtfs } = useMemo(() => {
    const seenStocks = new Set<string>();
    const seenEtfs = new Set<string>();
    const stocks: Array<{
      symbol: string;
      name: string;
      weightPct?: number;
      sortValue: number;
    }> = [];
    const etfs: Array<{
      symbol: string;
      name: string;
      weightPct?: number;
      sortValue: number;
    }> = [];

    for (const pos of portfolioPositions) {
      if (!pos.ticker) continue;
      const symbol = cleanTicker(pos.ticker).toUpperCase();
      if (!symbol) continue;
      const item = {
        symbol,
        name: pos.name || symbol,
        weightPct: pos.weightPct,
        sortValue: pos.weightPct ?? pos.currentValue ?? 0,
      };
      if (isETF(pos)) {
        if (!seenEtfs.has(symbol)) {
          seenEtfs.add(symbol);
          etfs.push(item);
        }
      } else {
        if (!seenStocks.has(symbol)) {
          seenStocks.add(symbol);
          stocks.push(item);
        }
      }
    }

    return {
      portfolioStocks: stocks.sort((a, b) => b.sortValue - a.sortValue).slice(0, 8),
      portfolioEtfs: etfs.sort((a, b) => b.sortValue - a.sortValue).slice(0, 8),
    };
  }, [portfolioPositions]);

  // Posición coincidente en cartera para mostrar el badge en CompanyHeader
  const matchedPortfolioPosition = useMemo(() => {
    if (!selectedTicker || portfolioPositions.length === 0) return null;
    const upperSelected = selectedTicker.toUpperCase();
    const baseSelected = normalizeTickerBase(selectedTicker);

    return (
      portfolioPositions.find((pos) => {
        const raw = pos.ticker.toUpperCase();
        const cleaned = cleanTicker(pos.ticker).toUpperCase();
        return (
          raw === upperSelected ||
          cleaned === upperSelected ||
          normalizeTickerBase(pos.ticker) === baseSelected
        );
      }) || null
    );
  }, [selectedTicker, portfolioPositions]);

  const { data, isLoading, isError, error, refetch } =
    useQuery<CompanyFundamentalsData>({
      queryKey: ["fundamentals-data", selectedTicker, periodType],
      queryFn: async () => {
        if (!selectedTicker) throw new Error("No ticker selected");
        const res = await fetch(
          `/api/fundamentals?ticker=${encodeURIComponent(selectedTicker)}&period=${periodType}&section=core`
        );
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || "Error al cargar datos fundamentales"
          );
        }
        return res.json();
      },
      enabled: !!selectedTicker,
      staleTime: 2 * 60 * 60 * 1000,
    });

  // Previsiones en paralelo con core en la pestaña Negocio (sin waterfall)
  const estimates = useQuery<CompanyFundamentalsData>({
    queryKey: ["fundamentals-estimates", selectedTicker, periodType],
    queryFn: async () => {
      const res = await fetch(
        `/api/fundamentals?ticker=${encodeURIComponent(selectedTicker!)}&period=${periodType}&section=estimates`
      );
      if (!res.ok)
        throw new Error("Previsiones no disponibles en este momento");
      return res.json();
    },
    enabled:
      !!selectedTicker && activeTab === "business" && periodType !== "ttm",
    staleTime: 2 * 60 * 60 * 1000,
  });

  const valuation = useQuery<CompanyFundamentalsData>({
    queryKey: ["fundamentals-valuation", selectedTicker],
    queryFn: async () => {
      const res = await fetch(
        `/api/fundamentals?ticker=${encodeURIComponent(selectedTicker!)}&section=valuation`
      );
      if (!res.ok)
        throw new Error("Valoraciones no disponibles en este momento");
      return res.json();
    },
    enabled: !!selectedTicker && activeTab === "valuation",
    staleTime: 2 * 60 * 60 * 1000,
  });

  const financialTab = activeTab !== "thesis";

  // Guardar el último perfil válido por ticker sin sobrescribir al cambiar Anual / Trimestral / TTM
  useEffect(() => {
    if (!data?.profile) return;
    setStableProfile((prev) => {
      if (!prev || prev.ticker !== data.profile.ticker) {
        return data.profile;
      }
      return prev;
    });
  }, [data?.profile]);

  const activeProfile = stableProfile || data?.profile || null;
  const isEtfView =
    activeProfile?.quoteType === "ETF" ||
    (!!data &&
      data.history.length === 0 &&
      (activeProfile?.sector === "ETF / Fondo" ||
        (!!matchedPortfolioPosition && isETF(matchedPortfolioPosition))));

  // Objeto de posición sintético para alimentar el visor de velas japonesas de cualquier activo buscado
  const syntheticPosition: T212Position | null = useMemo(() => {
    if (!activeProfile && !selectedTicker) return null;
    const price = activeProfile?.currentPrice ?? 0;
    return {
      ticker: activeProfile?.ticker || selectedTicker || "",
      name: activeProfile?.name || selectedTicker || "",
      currentPrice: price,
      quantity: 0,
      averagePrice: 0,
      ppl: 0,
      totalCost: 0,
      currentValue: 0,
      dailyChangePct: activeProfile?.changePercent || 0,
      broker: "T212",
    };
  }, [activeProfile, selectedTicker]);

  const showInitialSkeleton =
    !!selectedTicker && isLoading && !activeProfile && financialTab;

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-8">
      {/* 1. Buscador superior */}
      <TickerSearchBar
        currentTicker={selectedTicker}
        onSelectTicker={selectCompany}
      />

      {/* Aviso inline de cambios sin guardar en Mi tesis */}
      {pendingTicker && (
        <div
          role="alert"
          className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 flex-wrap text-xs font-sans"
        >
          <span className="text-amber-200">
            Tienes cambios sin guardar en tu tesis.
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => commitSelectCompany(pendingTicker)}
              className="px-3 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/30 text-amber-100 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              Descartar y cambiar a{" "}
              <span className="font-mono">{pendingTicker}</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingTicker(null)}
              className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-zinc-200 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              Seguir editando
            </button>
          </div>
        </div>
      )}

      {/* 2. Estado inicial sin empresa seleccionada */}
      {!selectedTicker && (
        <section className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-5 sm:p-7 space-y-6">
          <div className="flex items-start gap-3.5 max-w-xl">
            <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
              <Search className="w-4 h-4 text-sky-400" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h1 className="text-base font-sans font-semibold text-white">
                Análisis fundamental
              </h1>
              <p className="text-xs sm:text-[13px] text-zinc-400 font-sans leading-relaxed">
                Consulta estados financieros, márgenes, retorno al accionista,
                valoración y contexto técnico de empresas cotizadas, o abre la
                ficha de tus ETFs de El Suelo.
              </p>
            </div>
          </div>

          {portfolioStocks.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
              <h2 className="text-xs font-sans font-medium text-zinc-300">
                En tu cartera · Acciones
              </h2>
              <div className="flex flex-wrap gap-2">
                {portfolioStocks.map((stock) => (
                  <button
                    key={stock.symbol}
                    type="button"
                    onClick={() => selectCompany(stock.symbol)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] hover:border-sky-400/35 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {stock.symbol}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono tabular-nums truncate max-w-[120px]">
                      {stock.weightPct != null
                        ? formatPercentEs(stock.weightPct, 1)
                        : stock.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {portfolioEtfs.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
              <h2 className="text-xs font-sans font-medium text-zinc-300">
                En tu cartera · ETFs (El Suelo)
              </h2>
              <div className="flex flex-wrap gap-2">
                {portfolioEtfs.map((etf) => (
                  <button
                    key={etf.symbol}
                    type="button"
                    onClick={() => selectCompany(etf.symbol)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-500/[0.05] hover:bg-sky-500/[0.12] border border-sky-400/20 hover:border-sky-400/40 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    <span className="font-mono font-semibold text-sky-200 tabular-nums">
                      {etf.symbol}
                    </span>
                    <span className="text-[11px] text-zinc-400 font-mono tabular-nums truncate max-w-[120px]">
                      {etf.weightPct != null
                        ? formatPercentEs(etf.weightPct, 1)
                        : etf.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2.5 pt-4 border-t border-white/[0.06]">
            <h2 className="text-xs font-sans font-medium text-zinc-300">
              Populares
            </h2>
            <div className="flex flex-wrap gap-2">
              {POPULAR_TICKERS.map((ticker) => (
                <button
                  key={ticker}
                  type="button"
                  onClick={() => selectCompany(ticker)}
                  className="px-3 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.07] hover:border-sky-400/35 text-xs font-mono font-medium text-zinc-200 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                >
                  {ticker}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Skeleton de carga inicial */}
      {showInitialSkeleton && <HeaderAndTabsSkeleton />}

      {/* 4. Cabecera persistente (visible también en Mi tesis) + Submenú debajo */}
      {selectedTicker && !showInitialSkeleton && (
        <div className="space-y-3">
          {activeProfile && (
            <CompanyHeader
              profile={activeProfile}
              periodType={periodType}
              onChangePeriod={setPeriodType}
              activeTab={activeTab}
              isEtf={isEtfView}
              portfolioPosition={matchedPortfolioPosition}
              onOpenTechnicalChart={() => setIsTechnicalDrawerOpen(true)}
              onOpenAnalyst={() => analystRef.current?.open()}
              analystBusy={analystState.busy}
              analystOpen={analystState.open}
            />
          )}

          {!isEtfView && (
            <SubmenuTabs activeTab={activeTab} onChangeTab={setActiveTab} />
          )}
        </div>
      )}

      {/* Pestaña Mi tesis (solo en acciones; en ETFs se renderiza dentro de EtfFundamentalsView) */}
      {selectedTicker && !isEtfView && (
        <div hidden={activeTab !== "thesis"}>
          <InvestmentThesis
            key={selectedTicker}
            symbol={selectedTicker}
            onDirtyChange={setThesisDirty}
            onOpenAnalyst={() => analystRef.current?.open()}
          />
        </div>
      )}

      {/* Vista dedicada para ETFs */}
      {selectedTicker && !isLoading && !isError && activeProfile && isEtfView && (
        <EtfFundamentalsView
          ticker={selectedTicker}
          profile={activeProfile}
          onOpenTechnicalChart={() => setIsTechnicalDrawerOpen(true)}
          onThesisDirtyChange={setThesisDirty}
        />
      )}

      {/* 5. Estado de error */}
      {selectedTicker && isError && financialTab && (
        <div
          role="alert"
          className="p-4 sm:p-5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-200 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-sans font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
            <span>
              No se pudieron cargar los datos fundamentales de{" "}
              <span className="font-mono">{selectedTicker}</span>
            </span>
          </div>
          <p className="text-xs text-zinc-300 font-sans leading-relaxed">
            {error instanceof Error
              ? error.message
              : "El ticker no dispone de estados financieros publicados o es un ETF sin balance."}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-sans font-medium text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {/* 6. Contenido principal al cambiar período sobre empresa ya cargada */}
      {selectedTicker && isLoading && activeProfile && financialTab && (
        <div className="rounded-xl border border-white/[0.07] bg-[#0e131f]/50 p-5 text-xs font-sans text-zinc-400">
          Actualizando cuentas de{" "}
          <span className="font-mono text-zinc-200">{selectedTicker}</span>…
        </div>
      )}

      {/* 7. Contenido principal cuando los datos están listos (solo empresas) */}
      {selectedTicker &&
        !isLoading &&
        !isError &&
        data &&
        activeProfile &&
        !isEtfView &&
        financialTab && (
          <div className="space-y-4">
            {data.retrievedAt && (
              <p className="text-[11px] font-sans text-zinc-400">
                Cuentas actualizadas el {formatShortDateEs(data.retrievedAt)}.
                {data.cacheStale &&
                  " Mostrando copia en caché mientras se actualiza en segundo plano."}
              </p>
            )}

            {activeTab === "summary" && (
              <div className="space-y-4">
                <BusinessOverview
                  profile={activeProfile}
                  retrievedAt={data.retrievedAt}
                />
                <FundamentalSummary
                  history={data.history}
                  profile={activeProfile}
                  valuation={valuation.data?.valuation || data.valuation}
                  periodType={periodType}
                  onNavigate={setActiveTab}
                />
                <MarketRiskCard ticker={selectedTicker} />

                <section
                  aria-label="Contexto"
                  className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 overflow-hidden"
                >
                  <div className="px-4 sm:px-5 py-3.5 border-b border-white/[0.06]">
                    <h2 className="text-sm font-sans font-semibold text-white">
                      Contexto
                    </h2>
                  </div>
                  <div className="divide-y divide-white/[0.07]">
                    <LazyDisclosure label="Noticias recientes">
                      <CompanyNews ticker={selectedTicker} currency={activeProfile.currency} />
                    </LazyDisclosure>
                    <LazyDisclosure label="Fondos e instituciones">
                      <InstitutionalOwnership ticker={selectedTicker} currency={activeProfile.currency} />
                    </LazyDisclosure>
                    <LazyDisclosure label="Operaciones de altos cargos e insiders">
                      <InsiderTradingChart ticker={selectedTicker} />
                    </LazyDisclosure>
                  </div>
                </section>
              </div>
            )}

            {activeTab === "business" && (
              <div className="space-y-4">
                <h2 className="text-sm font-sans font-semibold text-white">
                  ¿Crece de forma rentable?
                </h2>
                {estimates.isFetching && (
                  <p className="text-xs font-sans text-zinc-400">
                    Cuentas disponibles · Cargando previsiones de consenso…
                  </p>
                )}
                {estimates.error && (
                  <p className="text-xs font-sans text-amber-300">
                    {estimates.error.message}{" "}
                    <button
                      type="button"
                      className="underline hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded"
                      onClick={() => estimates.refetch()}
                    >
                      Reintentar
                    </button>
                  </p>
                )}
                <GrowthChart
                  history={data.history}
                  forecasts={
                    periodType === "ttm" ? [] : estimates.data?.forecasts || []
                  }
                  currency={activeProfile.financialCurrency || "N/D"}
                  onCompare={(metricKey, label, unit) =>
                    setCompareConfig({ metricKey, label, unit })
                  }
                />
                <MarginsChart
                  history={data.history}
                  medians={data.medians}
                  onCompare={(metricKey, label, unit) =>
                    setCompareConfig({ metricKey, label, unit })
                  }
                />
                <LazyDisclosure label="Empresa frente a su industria" framed>
                  <IndustryComparison
                    ticker={selectedTicker}
                    onSelectTicker={selectCompany}
                  />
                </LazyDisclosure>
              </div>
            )}

            {activeTab === "strength" && (
              <div className="space-y-4">
                <h2 className="text-sm font-sans font-semibold text-white">
                  ¿Puede financiarse y pagar sus obligaciones?
                </h2>
                <CashFlowCard
                  history={data.history}
                  medians={data.medians}
                  currency={activeProfile.financialCurrency || "N/D"}
                  marketCurrency={activeProfile.currency}
                  periodType={periodType}
                  marketCap={activeProfile.marketCap}
                  enterpriseValue={activeProfile.enterpriseValue}
                />
                <ShareholderReturnCard
                  history={data.history}
                  currency={activeProfile.financialCurrency || "N/D"}
                  marketCurrency={activeProfile.currency}
                  periodType={periodType}
                  dividendYield={valuation.data?.valuation?.dividendYield ?? data.valuation?.dividendYield}
                  marketCap={activeProfile.marketCap}
                />
                <BalanceDebtCard
                  history={data.history}
                  medians={data.medians}
                  currency={activeProfile.financialCurrency || "N/D"}
                  periodType={periodType}
                />
              </div>
            )}

            {activeTab === "valuation" && (
              <div className="space-y-3">
                {valuation.isPending && !data.valuation ? (
                  <ValuationSkeleton />
                ) : (
                  <>
                    {valuation.isFetching && (
                      <p className="text-xs font-sans text-zinc-400">
                        Cargando múltiplos históricos…
                      </p>
                    )}
                    {valuation.error && (
                      <p className="text-xs font-sans text-amber-300">
                        {valuation.error.message}{" "}
                        <button
                          type="button"
                          className="underline hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded"
                          onClick={() => valuation.refetch()}
                        >
                          Reintentar
                        </button>
                      </p>
                    )}
                    <ValuationCard
                      valuation={valuation.data?.valuation || data.valuation}
                      historicalMultiples={
                        valuation.data?.historicalMultiples || []
                      }
                      historicalPending={
                        valuation.isPending || !!valuation.error
                      }
                      currentPrice={activeProfile.currentPrice}
                      currency={activeProfile.currency}
                    />
                    <AnalystConsensusCard ticker={selectedTicker} />
                    <TechnicalEntryCard
                      ticker={selectedTicker}
                      currency={activeProfile.currency}
                      onOpenTechnicalChart={() => setIsTechnicalDrawerOpen(true)}
                    />
                  </>
                )}
              </div>
            )}
          </div>
        )}

      {/* Analista IA (solo para acciones con cuentas empresariales) */}
      {selectedTicker && !isEtfView && (
        <FundamentalAnalyst
          key={`${selectedTicker}:${periodType}`}
          ref={analystRef}
          ticker={selectedTicker}
          period={periodType}
          dataRetrievedAt={data?.retrievedAt}
          dataVersion={data?.contentVersion}
          onRefreshData={() => {
            void refetch();
          }}
          onNavigateTab={setActiveTab}
          onStateChange={handleAnalystStateChange}
        />
      )}

      {/* Modal comparador de métricas entre dos empresas (Captura 7) */}
      {selectedTicker && data && compareConfig && (
        <MetricCompareModal
          open
          onClose={() => setCompareConfig(null)}
          baseTicker={selectedTicker}
          baseHistory={data.history}
          periodType={periodType}
          metricKey={compareConfig.metricKey}
          metricLabel={compareConfig.label}
          unitKind={compareConfig.unit}
          currency={activeProfile?.financialCurrency || activeProfile?.currency || "USD"}
        />
      )}

      {/* Cajón de gráfico técnico cargado dinámicamente bajo demanda */}
      {isTechnicalDrawerOpen && (
        <AssetDetailDrawer
          marketOnly
          position={syntheticPosition}
          onClose={() => setIsTechnicalDrawerOpen(false)}
        />
      )}
    </div>
  );
}

function LazyDisclosure({
  label,
  children,
  framed = false,
}: {
  label: string;
  children: React.ReactNode;
  framed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) setHasOpened(true);
      return next;
    });
  };

  return (
    <div
      className={
        framed
          ? "rounded-xl border border-white/[0.07] bg-[#0e131f]/70 overflow-hidden"
          : ""
      }
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left text-xs sm:text-[13px] font-sans font-medium text-zinc-200 hover:text-white hover:bg-white/[0.02] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/70"
      >
        <span>{label}</span>
        <ChevronDown
          aria-hidden="true"
          className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {hasOpened && (
        <div hidden={!open} className="px-4 sm:px-5 pb-4 pt-1">
          {children}
        </div>
      )}
    </div>
  );
}
