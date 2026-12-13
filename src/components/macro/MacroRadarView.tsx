"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import VixCompareChart from "./VixCompareChart";
import MacroCatalysts from "./MacroCatalysts";
import EarningsWeekCalendar from "./EarningsWeekCalendar";
import FearGreedGauge from "./FearGreedGauge";
import SectorRotationChart from "./SectorRotationChart";
import MacroRegimeCard from "./MacroRegimeCard";
import MarketHealthCard from "./MarketHealthCard";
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
    </div>
  );
}
