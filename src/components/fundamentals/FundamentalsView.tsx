"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, AlertCircle, RefreshCw, Search } from "lucide-react";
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
import FundamentalAnalyst, { type FundamentalAnalystHandle } from "./FundamentalAnalyst";
import AssetDetailDrawer from "@/components/dashboard/AssetDetailDrawer";
import { T212Position } from "@/types/trading212";
import {
  CompanyFundamentalsData,
  CompanyProfile,
  FundamentalPeriodType,
  FundamentalSubmenuTab,
} from "@/types/fundamentals";

interface FundamentalsViewProps {
  initialTicker?: string | null;
}

export default function FundamentalsView({
  initialTicker = null,
}: FundamentalsViewProps) {
  const [selectedTicker, setSelectedTicker] = useState<string | null>(initialTicker);
  const [periodType, setPeriodType] = useState<FundamentalPeriodType>("annual");
  const [activeTab, setActiveTab] = useState<FundamentalSubmenuTab>("summary");
  const [isTechnicalDrawerOpen, setIsTechnicalDrawerOpen] = useState(false);
  const [stableProfile, setStableProfile] = useState<CompanyProfile | null>(null);
  const [thesisDirty, setThesisDirty] = useState(false);
  const analystRef = useRef<FundamentalAnalystHandle>(null);
  const [analystState, setAnalystState] = useState({ open: false, busy: false });
  function selectCompany(ticker: string) {
    if (ticker === selectedTicker) return;
    if (thesisDirty && !window.confirm("Hay cambios sin guardar en tu tesis. ¿Cambiar de empresa y descartarlos?")) return;
    setThesisDirty(false);
    setStableProfile(null);
    setSelectedTicker(ticker);
  }

  // Sincronizar ticker si viene seleccionado desde otra sección (ej. Radar Sectorial)
  useEffect(() => {
    if (initialTicker) {
      setStableProfile(null);
      setSelectedTicker(initialTicker);
    }
  }, [initialTicker]);

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<CompanyFundamentalsData>({
    queryKey: ["fundamentals-data", selectedTicker, periodType],
    queryFn: async () => {
      if (!selectedTicker) throw new Error("No ticker selected");
      const res = await fetch(
        `/api/fundamentals?ticker=${encodeURIComponent(selectedTicker)}&period=${periodType}&section=core`
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Error al cargar datos fundamentales");
      }
      return res.json();
    },
    enabled: !!selectedTicker,
    staleTime: 2 * 60 * 60 * 1000,
  });

  const estimates = useQuery<CompanyFundamentalsData>({
    queryKey: ["fundamentals-estimates", selectedTicker, periodType],
    queryFn: async () => {
      const res = await fetch(`/api/fundamentals?ticker=${encodeURIComponent(selectedTicker!)}&period=${periodType}&section=estimates`);
      if (!res.ok) throw new Error("Previsiones no disponibles en este momento");
      return res.json();
    },
    enabled: !!selectedTicker && !!data && activeTab === "business" && periodType !== "ttm",
    staleTime: 2 * 60 * 60 * 1000,
  });
  const valuation = useQuery<CompanyFundamentalsData>({
    queryKey: ["fundamentals-valuation", selectedTicker],
    queryFn: async () => {
      const res = await fetch(`/api/fundamentals?ticker=${encodeURIComponent(selectedTicker!)}&section=valuation`);
      if (!res.ok) throw new Error("Valoraciones no disponibles en este momento");
      return res.json();
    },
    enabled: !!selectedTicker && activeTab === "valuation",
    staleTime: 2 * 60 * 60 * 1000,
  });
  const financialTab = activeTab !== "thesis";
  // Estabilizar el perfil del ticker para que nunca oscilen decimales al cambiar Anual / Trimestral / TTM
  useEffect(() => {
    if (data?.profile) {
      setStableProfile((prev) => {
        if (!prev || prev.ticker !== data.profile.ticker) {
          return data.profile;
        }
        return data.profile;
      });
    }
  }, [data?.profile]);

  const activeProfile = stableProfile || data?.profile;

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

  return (
    <div className="space-y-3 sm:space-y-4 max-w-5xl mx-auto pb-8">
      {/* 1. Buscador Superior con Autocompletado */}
      <TickerSearchBar
        currentTicker={selectedTicker}
         onSelectTicker={selectCompany}
      />
      {selectedTicker && <SubmenuTabs activeTab={activeTab} onChangeTab={setActiveTab} />}
      {selectedTicker && <div hidden={activeTab !== "thesis"}><InvestmentThesis key={selectedTicker} symbol={selectedTicker} onDirtyChange={setThesisDirty} onOpenAnalyst={() => analystRef.current?.open()} /></div>}

      {/* 2. Estado Inicial: Sin acción seleccionada (Esperando búsqueda) */}
      {!selectedTicker && (
        <div className="p-8 sm:p-12 rounded-2xl bg-[#080b11]/80 border border-white/[0.08] backdrop-blur-md flex flex-col items-center justify-center text-center space-y-4 font-mono select-none">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-zinc-400 shadow-inner">
            <Search className="w-5 h-5 text-sky-400" />
          </div>

          <div className="space-y-1.5 max-w-md">
            <span className="text-sm font-bold text-white block">
              Explorador de Fundamentales
            </span>
            <p className="text-xs text-zinc-400 font-sans leading-relaxed">
              Busca una empresa para consultar sus estados financieros y previsiones de analistas. Los ETF no disponen de cuentas empresariales comparables.
            </p>
          </div>

          {/* Accesos rápidos sugeridos */}
          <div className="pt-2 flex items-center gap-1.5 flex-wrap justify-center text-[10px]">
            <span className="text-zinc-500 uppercase tracking-wider text-[9px] mr-1">
              Popular:
            </span>
            {["NVDA", "AAPL", "MSFT", "AMZN", "ITX.MC"].map((t) => (
              <button
                key={t}
                onClick={() => {
                  selectCompany(t);
                }}
                className="px-2.5 py-1 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] hover:border-sky-500/30 text-zinc-300 hover:text-white transition-all font-bold"
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3. Estado de Carga */}
      {selectedTicker && isLoading && financialTab && (
        <div className="p-8 rounded-2xl bg-[#080b11]/80 border border-white/[0.08] backdrop-blur-md flex flex-col items-center justify-center space-y-3 font-mono text-zinc-400">
          <Loader2 className="w-8 h-8 animate-spin text-sky-400" />
          <span className="text-xs">
            Extrayendo cuentas anuales y previsiones de {selectedTicker}...
          </span>
        </div>
      )}

      {/* 4. Estado de Error */}
      {selectedTicker && isError && financialTab && (
        <div className="p-5 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 font-mono text-xs space-y-2">
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>No se pudieron cargar los datos fundamentales de {selectedTicker}</span>
          </div>
          <p className="text-[11px] text-zinc-400 font-sans">
            {error instanceof Error ? error.message : "El ticker no dispone de estados financieros publicados o es un ETF sin balance."}
          </p>
          <button
            onClick={() => refetch()}
            className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-white flex items-center gap-1.5 transition-colors mt-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      {/* 5. Contenido Principal cuando los datos están listos */}
      {selectedTicker && !isLoading && !isError && data && activeProfile && financialTab && (
        <>
          {/* Cabecera de la Compañía (Logo, Nombre, Cotización, Selector Temporal y Botón Gráfico Técnico) */}
          <CompanyHeader
            profile={activeProfile}
            periodType={periodType}
            onChangePeriod={(newPeriod) => setPeriodType(newPeriod)}
            onOpenTechnicalChart={() => setIsTechnicalDrawerOpen(true)}
            onOpenAnalyst={() => analystRef.current?.open()}
            analystBusy={analystState.busy}
            analystOpen={analystState.open}
          />

          {data.retrievedAt && <p className="text-[11px] text-zinc-500">
            Cuentas consultadas: {new Date(data.retrievedAt).toLocaleString("es-ES")}.
            {data.cacheStale && " Copia anterior en caché; se está intentando actualizar en segundo plano. Vuelve a consultar para ver la nueva versión."}
          </p>}

          {/* Bloques Modulares según la Pestaña Activa */}
          <div className="transition-all duration-200">
            {activeTab === "summary" && <div className="space-y-3">
              <BusinessOverview profile={activeProfile} retrievedAt={data.retrievedAt} />
              <FundamentalSummary history={data.history} onNavigate={setActiveTab} />
              <MarketRiskCard ticker={selectedTicker} />
              <section aria-label="Contexto" className="rounded-xl border border-white/10 p-3 space-y-3">
                <h2 className="text-sm font-semibold">Contexto</h2>
                <LazyDisclosure label="Noticias"><CompanyNews ticker={selectedTicker} /></LazyDisclosure>
                <LazyDisclosure label="Fondos e instituciones"><InstitutionalOwnership ticker={selectedTicker} /></LazyDisclosure>
                <LazyDisclosure label="Operaciones de altos cargos e insiders (Compras / Ventas)">
                  <InsiderTradingChart ticker={selectedTicker} />
                </LazyDisclosure>
              </section>
            </div>}
            {activeTab === "business" && <div className="space-y-4">
              <h2 className="text-sm font-semibold">¿Crece de forma rentable?</h2>
              {estimates.isFetching && <p className="text-xs text-zinc-400 mb-2">Cuentas disponibles · Cargando previsiones por separado…</p>}
              {estimates.error && <p className="text-xs text-amber-300 mb-2">{estimates.error.message} <button className="underline" onClick={() => estimates.refetch()}>Reintentar</button></p>}
              <GrowthChart
                history={data.history}
                forecasts={periodType === "ttm" ? [] : estimates.data?.forecasts || []}
                currency={activeProfile.financialCurrency || "N/D"}
              />
              <MarginsChart
                history={data.history}
                medians={data.medians}
              />
              <LazyDisclosure label="Empresa vs. industria"><IndustryComparison ticker={selectedTicker} /></LazyDisclosure>
            </div>}

            {activeTab === "strength" && <div className="space-y-4">
              <h2 className="text-sm font-semibold">¿Puede financiarse y pagar sus obligaciones?</h2>
              <CashFlowCard
                history={data.history}
                medians={data.medians}
                currency={activeProfile.financialCurrency || "N/D"}
              />
              <BalanceDebtCard
                history={data.history}
                medians={data.medians}
                currency={activeProfile.financialCurrency || "N/D"}
              />
            </div>}

            {activeTab === "valuation" && <>
              {valuation.isFetching && <p className="text-xs text-zinc-400 mb-2">Cargando múltiplos históricos…</p>}
              {valuation.error && <p className="text-xs text-amber-300 mb-2">{valuation.error.message} <button className="underline" onClick={() => valuation.refetch()}>Reintentar</button></p>}
              <ValuationCard
                valuation={valuation.data?.valuation || data.valuation}
                historicalMultiples={valuation.data?.historicalMultiples || []}
                historicalPending={valuation.isPending || !!valuation.error}
                currentPrice={activeProfile.currentPrice}
                currency={activeProfile.currency}
              />
            </>}
          </div>
        </>
      )}
      {selectedTicker && <FundamentalAnalyst key={`${selectedTicker}:${periodType}`} ref={analystRef}
        ticker={selectedTicker} period={periodType} dataRetrievedAt={data?.retrievedAt}
        dataVersion={data?.contentVersion} onRefreshData={() => { void refetch(); }}
        onStateChange={setAnalystState} />}

      {/* 6. Cajón de Gráfico Técnico con Velas Japonesas y TradingView */}
      <AssetDetailDrawer
        marketOnly
        position={isTechnicalDrawerOpen ? syntheticPosition : null}
        onClose={() => setIsTechnicalDrawerOpen(false)}
      />
    </div>
  );
}

function LazyDisclosure({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details className="rounded-xl border border-white/10 p-3 text-xs" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-zinc-200">{label}</summary>
    {open && <div className="mt-3">{children}</div>}
  </details>;
}
