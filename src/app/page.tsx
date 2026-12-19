"use client";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Header from "@/components/Header";
import GlobalAiCopilotDrawer from "@/components/GlobalAiCopilotDrawer";
import KpiHeader from "@/components/dashboard/KpiHeader";
import ProfitChart from "@/components/dashboard/ProfitChart";
import SecondaryMetrics from "@/components/dashboard/SecondaryMetrics";
import PortfolioDonut from "@/components/dashboard/PortfolioDonut";
import PositionsTable from "@/components/dashboard/PositionsTable";
import MonthlyHeatmap from "@/components/dashboard/MonthlyHeatmap";
import TransactionHistory from "@/components/dashboard/TransactionHistory";
import TradeActivity from "@/components/dashboard/TradeActivity";
import SettingsDrawer from "@/components/dashboard/SettingsDrawer";
import UnpricedPositions from "@/components/UnpricedPositions";
import SueloIndicatorBar from "@/components/dashboard/SueloIndicatorBar";
import MotionPanel from "@/components/ui/MotionPanel";
import ObsidianBackdrop from "@/components/ui/ObsidianBackdrop";
import { DashboardData, BrokerFilter, T212Position, Timeframe } from "@/types/trading212";
import { AlertCircle, RefreshCw } from "lucide-react";
import { fetchDashboardData } from "@/lib/dashboardClient";

const TabSkeleton = () => (
  <div className="space-y-3 pt-3">
    <div className="h-24 bg-white/[0.02] rounded-xl animate-pulse" />
    <div className="h-56 bg-white/[0.02] rounded-xl animate-pulse" />
  </div>
);

const PortfolioMapTab = dynamic(() => import("@/components/map/PortfolioMapTab"), {
  ssr: false,
  loading: TabSkeleton,
});
const MacroRadarView = dynamic(() => import("@/components/macro/MacroRadarView"), {
  ssr: false,
  loading: TabSkeleton,
});
const FundamentalsView = dynamic(() => import("@/components/fundamentals/FundamentalsView"), {
  ssr: false,
  loading: TabSkeleton,
});
const MoneyPlanView = dynamic(() => import("@/components/dashboard/MoneyPlanView"), {
  ssr: false,
  loading: TabSkeleton,
});
const RebalanceDrawer = dynamic(() => import("@/components/dashboard/RebalanceDrawer"), {
  ssr: false,
});
const AssetDetailDrawer = dynamic(() => import("@/components/dashboard/AssetDetailDrawer"), {
  ssr: false,
});
const RevolutAddModal = dynamic(() => import("@/components/RevolutAddModal"), {
  ssr: false,
});

export default function DashboardPage() {
  const [currentBroker, setCurrentBroker] = useState<BrokerFilter>("all");
  const [chartTimeframe, setChartTimeframe] = useState<Timeframe>("M");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCopilotOpen, setIsCopilotOpen] = useState(false);
  const [isRevolutModalOpen, setIsRevolutModalOpen] = useState(false);
  const [editingRevolutPosition, setEditingRevolutPosition] = useState<T212Position | null>(null);
  const [isRefreshedRecently, setIsRefreshedRecently] = useState(false);
  const [isForceFetching, setIsForceFetching] = useState(false);
  const [activeMainTab, setActiveMainTab] = useState<"portfolio" | "map" | "macro" | "fundamentals" | "plan">("portfolio");
  const [selectedAssetForDetails, setSelectedAssetForDetails] = useState<T212Position | null>(null);
  const [selectedFundamentalTicker, setSelectedFundamentalTicker] = useState<string | null>(null);
  const [isRebalanceOpen, setIsRebalanceOpen] = useState(false);

  // Cargar preferencia de broker guardada en localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("preferred_broker") as BrokerFilter | null;
      if (saved && ["all", "t212", "revolut"].includes(saved)) {
        setCurrentBroker(saved);
      }
    }
  }, []);

  const handleSelectBroker = (broker: BrokerFilter) => {
    setCurrentBroker(broker);
    if (typeof window !== "undefined") {
      localStorage.setItem("preferred_broker", broker);
    }
  };

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery<DashboardData>({
    queryKey: ["portfolio-dashboard", currentBroker],
    queryFn: () => fetchDashboardData(currentBroker),
    refetchInterval: 60 * 1000,
    enabled: activeMainTab !== "plan",
  });

  const queryClient = useQueryClient();
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const handleManualRefresh = async () => {
    setIsForceFetching(true);
    try {
      const fresh = await fetchDashboardData(currentBroker, true);
      queryClient.setQueryData(["portfolio-dashboard", currentBroker], fresh);
      setIsRefreshedRecently(true);
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => setIsRefreshedRecently(false), 2500);
    } catch (err) {
      console.warn("Error en refresco:", err);
    } finally {
      setIsForceFetching(false);
    }
  };

  return (
    <div className="relative isolate min-h-screen text-zinc-100 flex flex-col font-sans overflow-x-clip">
      <ObsidianBackdrop variant={activeMainTab} />

      {/* Header Fijo con Selector de Carteras y Switcher Macro & Radar */}
      <Header
        currentBroker={currentBroker}
        onSelectBroker={handleSelectBroker}
        isDemoData={data?.isDemoData ?? true}
        lastUpdated={data?.lastUpdated}
        isFetching={isFetching || isForceFetching}
        isRefreshedRecently={isRefreshedRecently}
        onRefresh={handleManualRefresh}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenCopilot={() => setIsCopilotOpen(true)}
        copilotOpen={isCopilotOpen}
        onOpenRevolutAdd={() => {
          setEditingRevolutPosition(null);
          setIsRevolutModalOpen(true);
        }}
        activeTab={activeMainTab}
        onSelectTab={(tab) => {
          setSelectedFundamentalTicker(null);
          setActiveMainTab(tab);
        }}
      />

      {/* Contenido Principal */}
      <main className="relative z-10 flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 pt-3 pb-10 space-y-3 sm:space-y-4 overflow-x-clip">
        {/* Skeleton de carga minimalista */}
        {activeMainTab === "portfolio" && isLoading && (
          <div className="space-y-4 pt-3">
            <div className="h-20 bg-white/[0.02] rounded-md animate-pulse" />
            <div className="h-64 bg-white/[0.02] rounded-md animate-pulse" />
            <div className="h-16 bg-white/[0.02] rounded-md animate-pulse" />
            <div className="h-44 bg-white/[0.02] rounded-md animate-pulse" />
          </div>
        )}

        {/* Estado de Error */}
        {activeMainTab !== "plan" && isError && (
          <div className="p-4 rounded-lg bg-rose-950/20 border border-rose-800/40 text-center space-y-2.5 my-4">
            <AlertCircle className="w-5 h-5 text-rose-400 mx-auto" />
            <div className="text-xs font-semibold text-rose-200">
              Error al conectar con el servidor
            </div>
            <p className="text-[11px] text-rose-300 font-mono">
              {error instanceof Error ? error.message : "Error inesperado"}
            </p>
            <button
              onClick={() => refetch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reintentar</span>
            </button>
          </div>
        )}

        {/* Posiciones sin precio */}
        {activeMainTab !== "plan" && data && <UnpricedPositions positions={data.unpricedPositions || []} onResolved={() => {
          queryClient.invalidateQueries({ queryKey: ["portfolio-dashboard"] });
          queryClient.invalidateQueries({ queryKey: ["asset-details"] });
          queryClient.invalidateQueries({ queryKey: ["fundamentals-data"] });
        }} />}

        <MotionPanel key={activeMainTab} variant="tab" className="space-y-3 sm:space-y-4">
          {/* Vista Alternativa 1: Macro & Radar */}
          {activeMainTab === "macro" && (
            <MacroRadarView
              currentBroker={currentBroker}
              onSelectStock={(ticker) => {
                setSelectedFundamentalTicker(ticker);
                setActiveMainTab("fundamentals");
              }}
            />
          )}

          {/* Vista Alternativa 2: Mapa de Cartera (Criterio Fitintrade) */}
          {activeMainTab === "map" && data && (
            <PortfolioMapTab
              positions={data.positions ?? []}
              totalInvested={data.accountSummary?.totalInvested ?? 0}
              currentBroker={currentBroker}
              onSelectAsset={(pos) => setSelectedAssetForDetails(pos)}
            />
          )}

          {/* Vista Alternativa 3: Fundamentales (Buscador, Historia + Previsión Consenso, Márgenes, Caja, Balance) */}
          {activeMainTab === "fundamentals" && (
            <FundamentalsView
              initialTicker={selectedFundamentalTicker}
              portfolioPositions={data?.positions || []}
            />
          )}

          {/* Vista Alternativa 4: Plan de dinero */}
          {activeMainTab === "plan" && <MoneyPlanView onBack={() => setActiveMainTab("portfolio")} />}

          {/* Dashboard Mi Cartera: Datos Renderizados */}
          {activeMainTab === "portfolio" && data && (
            <>
              {/* 1. Héroe Tipográfico: Beneficio Real de la cartera activa */}
              <KpiHeader
                summary={data.accountSummary}
                canEditRevolutCash={currentBroker !== "t212"}
                onCashUpdated={() => refetch()}
                profitLabel={
                  currentBroker === "t212" || (currentBroker === "revolut" && data.revolutHasCashFlows)
                    ? "Beneficio desde aportaciones"
                    : currentBroker === "revolut"
                      ? "P/L de posiciones abiertas"
                      : data.revolutHasCashFlows
                        ? "Beneficio desde aportaciones"
                        : "Resultado parcial de cartera"
                }
                investedLabel={
                  currentBroker === "revolut" && !data.revolutHasCashFlows
                    ? "Coste de posiciones abiertas"
                    : currentBroker === "all"
                      ? "Aportación Total"
                      : "Aportaciones netas"
                }
              />

              {/* 2. Gráfico con Dropdown de Vistas + Selector Temporal Debajo */}
              <ProfitChart
                data={data.chartData}
                currentProfit={data.accountSummary?.realProfit ?? 0}
                currentBroker={currentBroker}
                selectedTimeframe={chartTimeframe}
                onTimeframeChange={setChartTimeframe}
              />

              {/* 3. Métricas Secundarias en Fila Dividida (TWR, vs S&P, Concentración, Diversificación) */}
              <SecondaryMetrics metrics={data.metrics} />

              {/* 4. Distribución de Cartera */}
              <PortfolioDonut
                positions={data.positions ?? []}
                totalValue={data.accountSummary?.totalValue ?? 0}
              />

              {/* Micro-Barra de Diagnóstico de Suelo (Criterio Fitintrade) */}
              <SueloIndicatorBar
                positions={data.positions ?? []}
                onOpenMap={() => setActiveMainTab("map")}
              />

              {/* 5. Tabla de Posiciones con indicador de broker, edición y apertura de ficha técnica */}
              <PositionsTable
                positions={data.positions ?? []}
                currentBroker={currentBroker}
                eurUsdRate={data.eurUsdRate}
                onSelectPosition={(pos) => setSelectedAssetForDetails(pos)}
                onOpenRebalance={() => setIsRebalanceOpen(true)}
                onEditPosition={(pos) => {
                  setEditingRevolutPosition(pos);
                  setIsRevolutModalOpen(true);
                }}
              />

              {/* 6. Heatmap de Rendimiento Mensual */}
              <MonthlyHeatmap heatmapData={data.heatmap ?? []} estimated={data.heatmapEstimated} />

              <TradeActivity events={data.tradeActivity} notice={data.tradeActivityNotice} />

              {/* Movimientos de efectivo (depósitos, retiradas e intereses), separados de las órdenes */}
              <TransactionHistory transactions={data.transactions ?? []} />
            </>
          )}
        </MotionPanel>
      </main>

      {/* Ficha Técnica Profesional con Velas Japonesas y Fundamentales */}
      {selectedAssetForDetails && (
        <AssetDetailDrawer
          position={selectedAssetForDetails}
          onClose={() => setSelectedAssetForDetails(null)}
        />
      )}

      {/* Drawer de Ajustes y Snapshot */}
      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        isDemoData={data?.isDemoData ?? true}
        onSnapshotTaken={() => refetch()}
        onOpenMoneyPlan={() => {
          setIsSettingsOpen(false);
          setActiveMainTab("plan");
        }}
      />

      {/* Modal para Añadir/Editar Acciones de Revolut */}
      {isRevolutModalOpen && (
        <RevolutAddModal
          isOpen={isRevolutModalOpen}
          onClose={() => {
            setIsRevolutModalOpen(false);
            setEditingRevolutPosition(null);
          }}
          onSuccess={() => refetch()}
          initialPosition={editingRevolutPosition}
        />
      )}

      {/* Drawer de Rebalanceo Inteligente */}
      {isRebalanceOpen && (
        <RebalanceDrawer
          isOpen={isRebalanceOpen}
          onClose={() => setIsRebalanceOpen(false)}
          positions={data?.positions ?? []}
        />
      )}

      {/* Copiloto IA Global (Cartera + Histórico + Macro + Radar + Web) */}
      <GlobalAiCopilotDrawer
        open={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        currentBroker={currentBroker}
        dashboardData={data}
      />
    </div>
  );
}
