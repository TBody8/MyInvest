"use client";

import { useMemo, useState, useEffect } from "react";
import { T212Position } from "@/types/trading212";
import { formatEur } from "@/lib/utils";
import {
  readCustomClassifications,
  summarizePortfolioBuckets,
  type CustomClassificationMap,
} from "@/lib/portfolioBuckets";
import { ShieldCheck, Target, ChevronRight, PieChart } from "lucide-react";

interface SueloIndicatorBarProps {
  positions: T212Position[];
  onOpenMap?: () => void;
}

export default function SueloIndicatorBar({ positions = [], onOpenMap }: SueloIndicatorBarProps) {
  const [customMap, setCustomMap] = useState<CustomClassificationMap>({});

  useEffect(() => {
    setCustomMap(readCustomClassifications());
    const onStorage = () => setCustomMap(readCustomClassifications());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const summary = useMemo(
    () => summarizePortfolioBuckets(positions, customMap),
    [positions, customMap],
  );

  const sueloVal = summary.sueloCapital;
  const empresasVal = summary.conviccionCapital;
  const sueloPct = summary.sueloPctOfLongTerm;
  const empresasPct = summary.conviccionPctOfLongTerm;
  const hasFunds = summary.largoPlazoCapital > 0;
  const isOptimal = hasFunds && sueloPct >= 60 && sueloPct <= 70;
  const totalLongRatio = Math.min(1, Math.max(0, (sueloPct + empresasPct) / 100));
  const sueloRatio = Math.min(1, Math.max(0, sueloPct / 100));

  return (
    <button
      type="button"
      onClick={onOpenMap}
      className="w-full text-left my-3 p-3 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] hover:border-sky-500/30 transition-[background-color,border-color,transform] duration-200 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 cursor-pointer font-mono text-xs group"
      title="Toca para explorar el Mapa de Arquitectura de Cartera completo"
    >
      {/* Fila 1: Encabezado y Estado */}
      <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.04] flex-wrap gap-1">
        <div className="flex items-center gap-1.5 text-zinc-400 text-[10px] uppercase font-bold tracking-wider">
          <PieChart className="w-3.5 h-3.5 text-sky-400" />
          <span>Estructura de Cartera · Criterio Fitintrade</span>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={`text-[9px] px-2 py-0.5 rounded font-bold border ${
              !hasFunds
                ? "bg-zinc-500/10 text-zinc-400 border-zinc-500/20"
                : isOptimal
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                : "bg-amber-500/10 text-amber-400 border-amber-500/20"
            }`}
          >
            {!hasFunds
              ? "Sin fondos"
              : isOptimal
              ? "Suelo en Rango (60-70%)"
              : "Requiere Rebalanceo"}
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-sky-400 transition-colors" />
        </div>
      </div>

      {/* Fila 2: Etiquetas numéricas de Suelo vs Convicciones */}
      <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[11px] pt-2 pb-1 font-semibold">
        <span className="text-sky-300 flex items-center gap-1.5 min-w-0 truncate">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>Suelo:</span>
          <strong className="text-white tabular-nums">{sueloPct}%</strong>
          <span className="text-[9px] sm:text-[10px] text-zinc-500 font-normal tabular-nums">({formatEur(sueloVal)})</span>
        </span>

        <span className="text-indigo-300 flex items-center gap-1.5 min-w-0 truncate justify-end">
          <Target className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
          <span>Convicción:</span>
          <strong className="text-white tabular-nums">{empresasPct}%</strong>
          <span className="text-[9px] sm:text-[10px] text-zinc-500 font-normal tabular-nums">({formatEur(empresasVal)})</span>
        </span>
      </div>

      {/* Fila 3: Barra de Progreso Dinámica (GPU scaleX) */}
      <div className="w-full h-2 bg-white/[0.06] rounded-full overflow-hidden relative mt-0.5">
        <div
          style={{ transform: `scaleX(${totalLongRatio})` }}
          className="absolute inset-0 bg-indigo-500 origin-left transition-transform duration-500"
        />
        <div
          style={{ transform: `scaleX(${sueloRatio})` }}
          className="absolute inset-0 bg-gradient-to-r from-sky-500 to-emerald-400 origin-left transition-transform duration-500"
        />
      </div>

      {/* Fila 4: Subtexto discreto de guía */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[9px] text-zinc-500 pt-1.5">
        <span>Objetivo Suelo: 60%–70%</span>
        <span>Tope: Máx 10% por empresa individual</span>
      </div>
    </button>
  );
}
