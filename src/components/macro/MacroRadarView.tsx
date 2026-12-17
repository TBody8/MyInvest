"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Radar } from "lucide-react";
import VixCompareChart from "./VixCompareChart";
import MacroCatalysts from "./MacroCatalysts";
import EarningsWeekCalendar from "./EarningsWeekCalendar";
import FearGreedGauge from "./FearGreedGauge";
import SectorRotationChart from "./SectorRotationChart";
import MacroRegimeCard from "./MacroRegimeCard";
import MarketHealthCard from "./MarketHealthCard";
import OpportunityRadarView from "./OpportunityRadarView";
import { BrokerFilter, DashboardData } from "@/types/trading212";
import { cleanTicker } from "@/lib/utils";
import { fetchDashboardData } from "@/lib/dashboardClient";

interface MacroRadarViewProps {
  currentBroker: BrokerFilter;
  onSelectStock?: (ticker: string) => void;
}

export default function MacroRadarView({
  currentBroker,
  onSelectStock,
}: MacroRadarViewProps) {
  const [subTab, setSubTab] = useState<"macro" | "radar">("macro");

  // Consultar posiciones de la cartera para marcar automáticamente qué acciones tiene ya el usuario
  const { data: dashboardData } = useQuery<DashboardData>({
    queryKey: ["portfolio-dashboard", currentBroker],
    queryFn: () => fetchDashboardData(currentBroker),
    staleTime: 60 * 1000,
  });

  const userTickers = useMemo(() => {
    return (dashboardData?.positions || []).map((p) => cleanTicker(p.ticker).toUpperCase());
  }, [dashboardData?.positions]);

  return (
    <div className="space-y-4">
      {/* Selector de sub-vista: Pulso Macro vs Radar de Entradas */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Secciones de Macro y Radar"
          className="inline-flex items-center w-full sm:w-auto rounded-lg bg-[#0e131f]/80 border border-white/[0.07] p-0.5 text-xs font-mono"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "macro"}
            onClick={() => setSubTab("macro")}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md transition-colors ${
              subTab === "macro"
                ? "bg-amber-400/20 text-amber-200 border border-amber-400/30 font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Pulso Macro</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "radar"}
            onClick={() => setSubTab("radar")}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md transition-colors ${
              subTab === "radar"
                ? "bg-sky-500/20 text-sky-200 border border-sky-400/30 font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Radar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Radar de Entradas</span>
          </button>
        </div>
      </div>

      {subTab === "radar" ? (
        <OpportunityRadarView userTickers={userTickers} onSelectStock={onSelectStock} />
      ) : (
        <>
          {/* 0. Panel de Pulso Macro: Tacómetro Fear & Greed + Rotación Sectorial (11 Sectores S&P) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5">
              <FearGreedGauge />
            </div>
            <div className="md:col-span-7">
              <SectorRotationChart userTickers={userTickers} onSelectStock={onSelectStock} />
            </div>
          </div>

          {/* 0.5. Régimen Macroeconómico Global (ai4trade Market Intel) */}
          <MacroRegimeCard />

          {/* 0.75. Salud Interna del Mercado (Amplitud S&P 100 + Ratios Risk-On/Risk-Off) */}
          <MarketHealthCard />

          {/* 1. Gráfico Doble Sincronizado Índice vs VIX */}
          <VixCompareChart />
          <EarningsWeekCalendar />

          {/* 2. Catalizadores Macro */}
          <MacroCatalysts />
        </>
      )}
    </div>
  );
}
