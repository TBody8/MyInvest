"use client";

import { useState, useEffect } from "react";
import { RefreshCw, SlidersHorizontal, Plus, Check, Activity, Compass, BarChart3, Sparkles } from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import PortfolioSwitcher from "@/components/PortfolioSwitcher";
import { BrokerFilter } from "@/types/trading212";

interface HeaderProps {
  currentBroker: BrokerFilter;
  onSelectBroker: (broker: BrokerFilter) => void;
  isDemoData: boolean;
  lastUpdated?: string;
  isFetching: boolean;
  isRefreshedRecently?: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOpenCopilot?: () => void;
  copilotOpen?: boolean;
  onOpenRevolutAdd: () => void;
  activeTab?: "portfolio" | "map" | "macro" | "fundamentals" | "plan";
  onSelectTab?: (tab: "portfolio" | "map" | "macro" | "fundamentals") => void;
}

export default function Header({
  currentBroker,
  onSelectBroker,
  isDemoData,
  lastUpdated,
  isFetching,
  isRefreshedRecently = false,
  onRefresh,
  onOpenSettings,
  onOpenCopilot,
  copilotOpen,
  onOpenRevolutAdd,
  activeTab = "portfolio",
  onSelectTab,
}: HeaderProps) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const formattedTime = isMounted && lastUpdated
    ? format(new Date(lastUpdated), "HH:mm", { locale: es })
    : "--:--";

  return (
    <header className="sticky top-0 z-30 w-full bg-[#080b11]/82 backdrop-blur-md border-b border-white/[0.07] px-3.5 py-2.5 sm:px-6">
      <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-x-2.5 gap-y-2">
        {/* Fila superior izquierda: Título + Selector de Carteras + Hora */}
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="font-bold text-sm tracking-tight text-zinc-100 hidden sm:inline shrink-0">
            Mis Inversiones
          </span>

          {/* Desplegable discreto de carteras */}
          <PortfolioSwitcher
            currentBroker={currentBroker}
            onSelectBroker={onSelectBroker}
          />

          {/* Indicador de última actualización */}
          <span className="text-[10px] text-zinc-500 font-mono hidden md:inline shrink-0">
            {formattedTime}
          </span>
        </div>

        {/* Selector de Pestaña Principal: en móvil ocupa la fila inferior completa con scroll horizontal suave */}
        {onSelectTab && (
          <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 min-w-0">
            <div className="flex sm:inline-flex items-center w-full sm:w-auto overflow-x-auto no-scrollbar p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] font-mono text-[10px]">
              <button
                type="button"
                onClick={() => onSelectTab("portfolio")}
                className={`flex-1 sm:flex-initial justify-center whitespace-nowrap px-2 py-1 sm:py-0.5 rounded transition-colors ${
                  activeTab === "portfolio"
                    ? "bg-white/[0.12] text-white font-bold"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Mi Cartera
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("map")}
                className={`flex-1 sm:flex-initial justify-center whitespace-nowrap px-2 py-1 sm:py-0.5 rounded transition-colors flex items-center gap-1 ${
                  activeTab === "map"
                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/30 font-bold"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Compass className="w-2.5 h-2.5 text-sky-400 shrink-0" />
                <span>Mapa Cartera</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("macro")}
                className={`flex-1 sm:flex-initial justify-center whitespace-nowrap px-2 py-1 sm:py-0.5 rounded transition-colors flex items-center gap-1 ${
                  activeTab === "macro"
                    ? "bg-amber-400/20 text-amber-300 border border-amber-400/30 font-bold"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Activity className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                <span className="hidden sm:inline">Macro & Radar</span>
                <span className="sm:hidden">Macro</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTab("fundamentals")}
                className={`flex-1 sm:flex-initial justify-center whitespace-nowrap px-2 py-1 sm:py-0.5 rounded transition-colors flex items-center gap-1 ${
                  activeTab === "fundamentals"
                    ? "bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <BarChart3 className="w-2.5 h-2.5 text-purple-400 shrink-0" />
                <span className="hidden sm:inline">Fundamentales</span>
                <span className="sm:hidden">Fundam.</span>
              </button>
            </div>
          </div>
        )}

        {/* Fila superior derecha: Botón condicional de Revolut + Refresco + Feedback + Ajustes */}
        <div className="order-2 sm:order-3 shrink-0 flex items-center gap-1.5">
          {/* Mensaje de confirmación de sincronización */}
          {isRefreshedRecently && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 transition-opacity duration-200">
              <Check className="w-2.5 h-2.5" />
              <span className="hidden sm:inline">Sincronizado</span>
            </span>
          )}

          {/* BOTÓN CONDICIONAL: Solo aparece si estás en la cartera de Revolut */}
          {currentBroker === "revolut" && (
            <button
              type="button"
              onClick={onOpenRevolutAdd}
              className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-mono text-zinc-200 hover:text-white transition-[color,background-color,transform] duration-150 active:scale-95"
            >
              <Plus className="w-3 h-3 text-sky-400" />
              <span>Añadir</span>
            </button>
          )}

          {/* Botón discreto Copiloto IA global */}
          {onOpenCopilot && (
            <button
              type="button"
              onClick={onOpenCopilot}
              title="Copiloto IA (Cartera, Macro y Radar)"
              aria-label="Abrir Copiloto IA"
              aria-expanded={!!copilotOpen}
              className={`w-8 h-8 rounded-md flex items-center justify-center active:scale-95 transition-[color,background-color,border-color,transform] duration-150 ${
                copilotOpen
                  ? "bg-violet-500/20 text-violet-200 border border-violet-400/35"
                  : "text-violet-300/85 hover:text-violet-200 hover:bg-violet-500/10"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          {/* Botón de refresco manual con protección contra Hydration Mismatch */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isMounted ? isFetching : false}
            title="Forzar actualización en vivo desde la API"
            aria-label="Actualizar datos"
            suppressHydrationWarning
            className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] active:scale-95 transition-[color,background-color,transform] duration-150 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 transition-transform duration-700 ${
                isMounted && isFetching ? "animate-spin text-emerald-400" : ""
              }`}
            />
          </button>

          {/* Botón de ajustes */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Ajustes y sincronización"
            suppressHydrationWarning
            className="w-8 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] active:scale-95 transition-[color,background-color,transform] duration-150"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
