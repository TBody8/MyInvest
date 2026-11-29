"use client";

import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import VixCompareChart from "./VixCompareChart";
import MacroCatalysts from "./MacroCatalysts";
import EarningsWeekCalendar from "./EarningsWeekCalendar";
import DcaAdvisorDrawer, { DcaRecommendation } from "./DcaAdvisorDrawer";
import FearGreedGauge from "./FearGreedGauge";
import SectorRotationChart from "./SectorRotationChart";
import MacroRegimeCard from "./MacroRegimeCard";
import {
  Sparkles,
  Loader2,
  AlertCircle,
  ChevronRight,
} from "lucide-react";
import { BrokerFilter, DashboardData } from "@/types/trading212";
import { cleanTicker } from "@/lib/utils";
import { fetchDashboardData } from "@/lib/dashboardClient";
import { readCustomClassifications } from "@/lib/portfolioBuckets";

interface MacroRadarViewProps {
  currentBroker: BrokerFilter;
  onSelectStock?: (ticker: string) => void;
}

export default function MacroRadarView({
  currentBroker,
  onSelectStock,
}: MacroRadarViewProps) {
  const [selectedAmount, setSelectedAmount] = useState<number>(100);
  const [customAmount, setCustomAmount] = useState<string>("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [advisorData, setAdvisorData] = useState<DcaRecommendation | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [isAdvisorDrawerOpen, setIsAdvisorDrawerOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectiveAmount = customAmount ? parseFloat(customAmount) || selectedAmount : selectedAmount;

  // Consultar posiciones de la cartera para marcar automáticamente qué acciones tiene ya el usuario
  const { data: dashboardData } = useQuery<DashboardData>({
    queryKey: ["portfolio-dashboard", currentBroker],
    queryFn: () => fetchDashboardData(currentBroker),
    staleTime: 60 * 1000,
  });

  const userTickers = useMemo(() => {
    return (dashboardData?.positions || []).map((p) => cleanTicker(p.ticker).toUpperCase());
  }, [dashboardData?.positions]);

  // Older recommendations had no verifiable price/analyst provenance.
  useEffect(() => {
    localStorage.removeItem("ai_dca_advisor_fitintrade_cache");
  }, []);

  const handleGenerateAdvice = async (shouldOpenDrawer = true) => {
    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      const customClassifications = readCustomClassifications();

      const res = await fetch("/api/ai/dca-advisor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: effectiveAmount,
          broker: currentBroker,
          customClassifications,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Error al generar recomendación");
      }

      setAdvisorData(data.recommendation);
      const timestamp = new Date().toISOString();
      setSavedAt(timestamp);

      if (typeof window !== "undefined") {
        localStorage.setItem(
          "ai_dca_advisor_fitintrade_cache",
          JSON.stringify({
            recommendation: data.recommendation,
            timestamp,
          })
        );
      }

      if (shouldOpenDrawer) {
        setIsAdvisorDrawerOpen(true);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Error inesperado al consultar la IA");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleOpenAdvisor = () => {
    if (advisorData) {
      setIsAdvisorDrawerOpen(true);
    } else {
      handleGenerateAdvice(true);
    }
  };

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

      {/* 1. Gráfico Doble Sincronizado Índice vs VIX */}
      <VixCompareChart />
      <EarningsWeekCalendar />

      {/* 2. Catalizadores Macro */}
      <MacroCatalysts />

      {/* 3. Banner compacto del Asistente DCA (deshabilitado temporalmente) */}
      <div className="border border-white/[0.06] rounded-xl bg-[#080b11]/70 px-3.5 py-3 font-mono text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 text-zinc-200 font-bold text-xs">
            <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Asistente DCA · Criterio Fitintrade</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400 font-normal">
              En pausa
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 font-sans leading-snug">
            Temporalmente no disponible: faltan datos verificables para fundamentar recomendaciones automáticas.
          </p>
          {errorMsg && (
            <div className="pt-1 text-rose-300 text-[11px] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleOpenAdvisor}
          disabled
          className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300 font-bold text-[11px] whitespace-nowrap transition-colors disabled:opacity-50"
        >
          {isAnalyzing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Analizando...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{advisorData ? "Ver Diagnóstico DCA" : "Abrir Asistente DCA"}</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </>
          )}
        </button>
      </div>

      {/* Modal 2: Vista Dedicada a Pantalla Completa del Asistente IA (DcaAdvisorDrawer) */}
      <DcaAdvisorDrawer
        isOpen={isAdvisorDrawerOpen}
        onClose={() => setIsAdvisorDrawerOpen(false)}
        advisorData={advisorData}
        effectiveAmount={effectiveAmount}
        isAnalyzing={isAnalyzing}
        onSelectAmount={(amt) => setSelectedAmount(amt)}
        customAmount={customAmount}
        onChangeCustomAmount={(val) => setCustomAmount(val)}
        onReanalyze={() => handleGenerateAdvice(true)}
        savedAt={savedAt}
      />
    </div>
  );
}
