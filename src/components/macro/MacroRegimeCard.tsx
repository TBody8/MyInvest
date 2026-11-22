"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, ShieldAlert, TrendingUp, TrendingDown, Minus, RefreshCw } from "lucide-react";
import { MacroRegimeResponse } from "@/lib/ai4trade";

export default function MacroRegimeCard() {
  const { data, isLoading, isError, refetch, isFetching } = useQuery<MacroRegimeResponse>({
    queryKey: ["ai4trade-macro-regime"],
    queryFn: async () => {
      const res = await fetch("/api/ai4trade/macro");
      if (!res.ok) throw new Error("Error cargando régimen macro");
      return res.json();
    },
    staleTime: 10 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className="p-5 rounded-2xl bg-[#080b11]/80 border border-white/[0.08] backdrop-blur-md font-mono text-xs text-zinc-400 animate-pulse flex items-center justify-center min-h-[140px]">
        <Activity className="w-4 h-4 animate-spin text-sky-400 mr-2" />
        <span>Calculando régimen macroeconómico global…</span>
      </div>
    );
  }

  if (isError || !data || !data.available) {
    return null; // Fail silently or do not disturb if unavailable
  }

  const verdict = (data.verdict || "neutral").toLowerCase();
  const isBullish = verdict.includes("bull");
  const isBearish = verdict.includes("bear");

  const verdictConfig = isBullish
    ? {
        label: "ALCISTA (Risk-On)",
        bg: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
        icon: TrendingUp,
      }
    : isBearish
    ? {
        label: "DEFENSIVO (Risk-Off)",
        bg: "bg-rose-500/10 text-rose-400 border-rose-500/20",
        icon: ShieldAlert,
      }
    : {
        label: "NEUTRAL / EQUILIBRADO",
        bg: "bg-amber-500/10 text-amber-400 border-amber-500/20",
        icon: Minus,
      };

  const VerdictIcon = verdictConfig.icon;

  return (
    <div className="p-5 rounded-2xl bg-[#080b11]/80 border border-white/[0.08] backdrop-blur-md font-mono space-y-4">
      {/* Cabecera */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-sky-400">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Régimen Macro & Factores de Riesgo
            </h3>
            <span className="text-[10px] text-zinc-500">
              ai4trade market-intel · {data.bullishCount} de {data.totalCount} señales alcistas
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border ${verdictConfig.bg}`}
          >
            <VerdictIcon className="w-3 h-3" />
            {verdictConfig.label}
          </span>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            title="Actualizar régimen macro"
            className="w-7 h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
          >
            <RefreshCw className={`w-3 h-3 ${isFetching ? "animate-spin text-sky-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Resumen sintetizado */}
      <p className="text-xs text-zinc-300 font-sans leading-relaxed">
        {data.summary}
      </p>

      {/* Grid de Señales Clave */}
      {data.signals && data.signals.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
          {data.signals.map((sig) => {
            const statusColor =
              sig.status === "bullish"
                ? "text-emerald-400 border-emerald-500/20 bg-emerald-500/5"
                : sig.status === "bearish"
                ? "text-rose-400 border-rose-500/20 bg-rose-500/5"
                : "text-zinc-300 border-white/[0.06] bg-white/[0.02]";

            return (
              <div
                key={sig.id}
                className={`p-2.5 rounded-xl border ${statusColor} space-y-1 transition-all`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-white truncate">{sig.label}</span>
                  <span className="uppercase text-[9px] px-1.5 py-0.5 rounded bg-black/40">
                    {sig.status}
                  </span>
                </div>
                <p className="text-[10px] text-zinc-400 font-sans line-clamp-2">
                  {sig.explanation}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
