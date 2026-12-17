"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Radar,
  RefreshCw,
  Star,
  ShieldCheck,
  AlertTriangle,
  Plus,
  BarChart3,
  SlidersHorizontal,
  Calendar,
  ChevronDown,
} from "lucide-react";
import type { MarketBreadthData } from "@/app/api/macro/breadth/route";
import type { OpportunityScreenerData, ScreenerItem } from "@/lib/opportunityScreener";
import { formatDecimalEs, formatPercentEs } from "@/lib/fundamentalFormat";
import TickerSearchBar from "@/components/fundamentals/TickerSearchBar";
import RadarSetupDrawer from "./RadarSetupDrawer";

interface OpportunityRadarViewProps {
  userTickers: string[];
  onSelectStock?: (ticker: string) => void;
}

type PresetFilter = "all" | "pullback" | "breakout" | "watchlist";
type RsiFilter = "all" | "60" | "50";

const WATCHLIST_KEY = "radar-watchlist-v1";

function loadWatchlist(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().toUpperCase())
      .slice(0, 25);
  } catch {
    return [];
  }
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  if (!values || values.length < 2) return <div className="w-14 h-5" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 56;
  const h = 20;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export default function OpportunityRadarView({
  userTickers,
  onSelectStock,
}: OpportunityRadarViewProps) {
  const queryClient = useQueryClient();
  const [preset, setPreset] = useState<PresetFilter>("all");
  const [hideEarningsRisk, setHideEarningsRisk] = useState<boolean>(true);
  const [rsiMax, setRsiMax] = useState<RsiFilter>("all");
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [watchHydrated, setWatchHydrated] = useState<boolean>(false);
  const [showAddInput, setShowAddInput] = useState<boolean>(false);
  const [selectedItem, setSelectedItem] = useState<ScreenerItem | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [showMacroHint, setShowMacroHint] = useState<boolean>(false);

  useEffect(() => {
    setWatchlist(loadWatchlist());
    setWatchHydrated(true);
  }, []);

  useEffect(() => {
    if (!watchHydrated || typeof window === "undefined") return;
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch {
      // ignore storage errors
    }
  }, [watchlist, watchHydrated]);

  const ownedSet = useMemo(() => new Set(userTickers.map((t) => t.toUpperCase())), [userTickers]);
  const watchSet = useMemo(() => new Set(watchlist), [watchlist]);

  // Extra tickers (user watchlist) passed to screener API
  const extraQuery = useMemo(() => watchlist.join(","), [watchlist]);

  const { data: breadthData } = useQuery<MarketBreadthData>({
    queryKey: ["macro-market-breadth"],
    queryFn: async () => {
      const res = await fetch("/api/macro/breadth");
      if (!res.ok) throw new Error("Error breadth");
      return res.json();
    },
    staleTime: 60 * 60_000,
    retry: false,
  });

  const { data, isPending, error, refetch } = useQuery<OpportunityScreenerData>({
    queryKey: ["macro-opportunity-screener", extraQuery],
    queryFn: async () => {
      const url = extraQuery
        ? `/api/macro/screener?extra=${encodeURIComponent(extraQuery)}`
        : "/api/macro/screener";
      const res = await fetch(url);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "No se pudo cargar el radar");
      return json;
    },
    staleTime: 30 * 60_000,
    retry: false,
  });

  const handleForceRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const url = extraQuery
        ? `/api/macro/screener?extra=${encodeURIComponent(extraQuery)}&force=true`
        : "/api/macro/screener?force=true";
      const res = await fetch(url);
      if (res.ok) {
        const fresh = (await res.json()) as OpportunityScreenerData;
        queryClient.setQueryData(["macro-opportunity-screener", extraQuery], fresh);
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const toggleWatchlist = (ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    if (!clean) return;
    setWatchlist((prev) =>
      prev.includes(clean) ? prev.filter((t) => t !== clean) : [...prev, clean].slice(0, 25)
    );
  };

  const handleAddFromSearch = (symbol: string) => {
    const clean = symbol.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    if (!clean) return;
    if (!watchlist.includes(clean)) {
      setWatchlist((prev) => [...prev, clean].slice(0, 25));
    }
    setShowAddInput(false);
    setPreset("watchlist");
  };

  const macroLight = useMemo(() => {
    const tone = breadthData?.diagnosis?.tone;
    const label = breadthData?.diagnosis?.label;
    if (tone === "emerald") {
      return {
        state: "green" as const,
        label: label || "Fondo sano",
        labelColor: "text-emerald-300",
        glow: "from-emerald-500/[0.09] via-transparent to-transparent",
        hint: "Tendencia y amplitud favorables: operativa normal en pullbacks y rupturas.",
      };
    }
    if (tone === "rose") {
      return {
        state: "red" as const,
        label: label || "Risk-Off",
        labelColor: "text-rose-300",
        glow: "from-rose-500/[0.09] via-transparent to-transparent",
        hint: "Entorno defensivo (Risk-Off): reduce tamaño de posición o espera giro de amplitud.",
      };
    }
    return {
      state: "amber" as const,
      label: label || "Consolidación mixta",
      labelColor: "text-amber-200",
      glow: "from-amber-400/[0.07] via-transparent to-transparent",
      hint: "Mercado mixto: sé selectivo, respeta Stop Loss y evita perseguir precios extendidos.",
    };
  }, [breadthData]);

  const passesSecondaryFilters = (item: ScreenerItem, forWatchlist: boolean) => {
    if (hideEarningsRisk && item.earningsWarning && !forWatchlist) return false;
    if (rsiMax !== "all" && item.rsi14 != null && item.rsi14 > Number(rsiMax)) return false;
    return true;
  };

  const tabCounts = useMemo(() => {
    const list = data?.items || [];
    let all = 0;
    let pullback = 0;
    let breakout = 0;
    let watch = 0;
    for (const item of list) {
      if (watchSet.has(item.ticker) && passesSecondaryFilters(item, true)) watch++;
      if (!passesSecondaryFilters(item, false)) continue;
      if (item.setup === "pullback") pullback++;
      if (item.setup === "breakout") breakout++;
      if (item.setup !== "none" || watchSet.has(item.ticker)) all++;
    }
    return { all, pullback, breakout, watch };
  }, [data, hideEarningsRisk, rsiMax, watchSet]);

  const filteredItems = useMemo(() => {
    const list = data?.items || [];
    return list.filter((item) => {
      if (preset === "pullback" && item.setup !== "pullback") return false;
      if (preset === "breakout" && item.setup !== "breakout") return false;
      if (preset === "watchlist" && !watchSet.has(item.ticker)) return false;
      if (preset === "all" && item.setup === "none" && !watchSet.has(item.ticker)) return false;

      return passesSecondaryFilters(item, preset === "watchlist");
    });
  }, [data, preset, hideEarningsRisk, rsiMax, watchSet]);

  const hiddenByFiltersCount = useMemo(() => {
    const list = data?.items || [];
    const totalInPreset = list.filter((item) => {
      if (preset === "pullback") return item.setup === "pullback";
      if (preset === "breakout") return item.setup === "breakout";
      if (preset === "watchlist") return watchSet.has(item.ticker);
      return item.setup !== "none" || watchSet.has(item.ticker);
    }).length;
    return Math.max(0, totalInPreset - filteredItems.length);
  }, [data, preset, watchSet, filteredItems.length]);

  const hiddenEarningsCount = useMemo(() => {
    if (!hideEarningsRisk || preset === "watchlist") return 0;
    const list = data?.items || [];
    return list.filter((item) => {
      if (preset === "pullback" && item.setup !== "pullback") return false;
      if (preset === "breakout" && item.setup !== "breakout") return false;
      if (preset === "all" && item.setup === "none") return false;
      return item.earningsWarning;
    }).length;
  }, [data, preset, hideEarningsRisk]);

  return (
    <div className="space-y-3 font-sans">
      {/* Tarjeta principal del Radar con franja de telemetría Obsidian integrada */}
      <section
        aria-label="Radar de Entradas Técnicas"
        className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 backdrop-blur-[2px] overflow-hidden"
      >
        {/* Franja superior de telemetría Macro (micro-semáforo LED + métricas en 1 línea) */}
        <div className="relative border-b border-white/[0.06] bg-[#080b11]/85">
          <div
            className={`pointer-events-none absolute inset-0 bg-gradient-to-r ${macroLight.glow}`}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setShowMacroHint((v) => !v)}
            aria-expanded={showMacroHint}
            className="relative w-full flex items-center justify-between gap-2 px-3 sm:px-4 py-2 text-left hover:bg-white/[0.02] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/60"
          >
            <div className="flex items-center gap-2 min-w-0">
              {/* Cápsula micro-semáforo de 3 LEDs */}
              <span
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#0b101b] px-1.5 py-1 shrink-0"
                aria-hidden="true"
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full transition-all ${
                    macroLight.state === "red"
                      ? "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]"
                      : "bg-white/[0.12]"
                  }`}
                />
                <span
                  className={`w-1.5 h-1.5 rounded-full transition-all ${
                    macroLight.state === "amber"
                      ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                      : "bg-white/[0.12]"
                  }`}
                />
                <span
                  className={`w-1.5 h-1.5 rounded-full transition-all ${
                    macroLight.state === "green"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                      : "bg-white/[0.12]"
                  }`}
                />
              </span>

              <span className="text-[11px] font-medium text-zinc-400 hidden sm:inline shrink-0">
                Régimen:
              </span>
              <span className={`text-[11.5px] font-semibold truncate ${macroLight.labelColor}`}>
                {macroLight.label}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] tabular-nums text-zinc-400">
              {breadthData?.breadth?.pctAboveSma50 != null && (
                <span>
                  SMA50{" "}
                  <span className="text-zinc-200 font-medium">
                    {formatDecimalEs(breadthData.breadth.pctAboveSma50, 0)}%
                  </span>
                </span>
              )}
              {breadthData?.risk && (
                <span className="hidden xs:inline sm:inline">
                  Riesgo{" "}
                  <span className="text-zinc-200 font-medium">
                    {breadthData.risk.riskOnCount}/{breadthData.risk.totalRatios}
                  </span>
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-500 transition-transform duration-200 ${
                  showMacroHint ? "rotate-180 text-zinc-300" : ""
                }`}
                aria-hidden="true"
              />
            </div>
          </button>

          {showMacroHint && (
            <div className="relative px-3 sm:px-4 pb-2.5 pt-0.5 text-[11px] text-zinc-400 leading-snug border-t border-white/[0.04]">
              {macroLight.hint}
            </div>
          )}
        </div>

        <div className="p-3 sm:p-4 space-y-3">
        {/* Cabecera + Presets */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-white/[0.06]">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Radar className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white truncate">Radar de Entradas</h2>
              {data && (
                <span className="text-[10px] font-mono text-zinc-400 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.06] shrink-0">
                  {data.universeSize} val.
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:hidden">
              <button
                type="button"
                onClick={() => setShowAddInput((v) => !v)}
                aria-label="Añadir ticker a Watchlist"
                className="h-7 px-2 rounded-md border border-white/[0.08] bg-white/[0.04] text-zinc-300 text-[10.5px] inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>Ticker</span>
              </button>
              <button
                type="button"
                onClick={() => void handleForceRefresh()}
                disabled={isRefreshing || isPending}
                aria-label="Actualizar radar"
                className="h-7 w-7 rounded-md border border-white/[0.08] bg-white/[0.04] text-zinc-300 flex items-center justify-center disabled:opacity-40"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="grid grid-cols-4 sm:flex sm:items-center w-full sm:w-auto rounded-lg bg-[#080b11]/85 border border-white/[0.07] p-0.5 text-[10px] sm:text-[10.5px] font-mono">
              {(
                [
                  { id: "all", label: "Todos", short: "Todos", count: tabCounts.all },
                  { id: "pullback", label: "Pullback", short: "Pullback", count: tabCounts.pullback },
                  { id: "breakout", label: "Breakout", short: "Breakout", count: tabCounts.breakout },
                  { id: "watchlist", label: "Watchlist", short: "Watch", count: tabCounts.watch },
                ] as Array<{ id: PresetFilter; label: string; short: string; count: number }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreset(tab.id)}
                  className={`px-1 sm:px-2 py-1 rounded-md whitespace-nowrap text-center transition-colors ${
                    preset === tab.id
                      ? "bg-white/[0.12] text-white font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span className="sm:hidden">{tab.short}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="ml-0.5 text-zinc-400">({tab.count})</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowAddInput((v) => !v)}
              aria-label="Añadir ticker a Watchlist"
              className="hidden sm:inline-flex h-7 px-2 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 text-[10.5px] items-center gap-1 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Watchlist</span>
            </button>
            <button
              type="button"
              onClick={() => void handleForceRefresh()}
              disabled={isRefreshing || isPending}
              title="Recalcular setups técnicos ahora"
              aria-label="Actualizar radar"
              className="hidden sm:flex h-7 w-7 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-300 items-center justify-center transition-colors disabled:opacity-40"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Buscador con autocompletado para añadir ticker a Watchlist */}
        {showAddInput && (
          <div className="space-y-1">
            <TickerSearchBar onSelectTicker={handleAddFromSearch} />
          </div>
        )}

        {/* Controles secundarios: Protección Earnings + RSI */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setHideEarningsRisk((v) => !v)}
            aria-pressed={hideEarningsRisk}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors ${
              hideEarningsRisk
                ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-200 font-medium"
                : "border-white/[0.08] bg-[#080b11]/60 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Ocultar Earnings ≤10d</span>
            {hiddenEarningsCount > 0 && (
              <span className="font-mono text-[10px] px-1 rounded bg-emerald-400/20 text-emerald-200">
                -{hiddenEarningsCount}
              </span>
            )}
          </button>

          <div className="inline-flex items-center gap-1 text-[10.5px] font-mono">
            <SlidersHorizontal className="w-3 h-3 text-zinc-500 mr-0.5" aria-hidden="true" />
            <span className="text-zinc-500">RSI:</span>
            {(
              [
                { id: "all", label: "Todos" },
                { id: "60", label: "≤60" },
                { id: "50", label: "≤50" },
              ] as Array<{ id: RsiFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRsiMax(opt.id)}
                className={`px-2 py-0.5 rounded border transition-colors ${
                  rsiMax === opt.id
                    ? "border-sky-400/35 bg-sky-500/15 text-sky-200 font-semibold"
                    : "border-white/[0.07] text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Estado de carga */}
        {isPending && (
          <div className="space-y-2 animate-pulse motion-reduce:animate-none" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-14 rounded-lg bg-white/[0.03]" />
            ))}
          </div>
        )}

        {/* Estado de error */}
        {error && !data && (
          <div role="alert" className="rounded-lg border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error.message}
            </span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="underline text-sky-300 hover:text-sky-200"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Estado vacío */}
        {data && filteredItems.length === 0 && (
          <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/50 p-5 text-center space-y-2">
            <p className="text-xs font-medium text-zinc-300">
              {preset === "watchlist" && watchlist.length === 0
                ? "Tu Watchlist está vacía."
                : hiddenByFiltersCount > 0
                  ? `Hay ${hiddenByFiltersCount} ${hiddenByFiltersCount === 1 ? "acción oculta" : "acciones ocultas"} por tus filtros activos.`
                  : "Ninguna acción cumple estos filtros ahora mismo."}
            </p>
            <p className="text-[11px] text-zinc-500">
              {preset === "watchlist" && watchlist.length === 0
                ? "Pulsa la estrella en cualquier valor o usa «+ Watchlist» para seguir tus empresas."
                : hiddenByFiltersCount > 0
                  ? "Los Breakouts suelen cotizar con RSI entre 50 y 72."
                  : "Prueba a cambiar de pestaña o actualizar el radar."}
            </p>
            {hiddenByFiltersCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setRsiMax("all");
                  setHideEarningsRisk(false);
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg border border-sky-400/35 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25 text-[11px] font-medium transition-colors"
              >
                Quitar filtros y mostrar ({hiddenByFiltersCount})
              </button>
            )}
          </div>
        )}

        {/* Vista MÓVIL: Tarjetas compactas (< md) */}
        {data && filteredItems.length > 0 && (
          <div className="space-y-1.5 md:hidden">
            {filteredItems.map((item) => {
              const isPos = (item.change1dPct ?? 0) >= 0;
              const isOwned = ownedSet.has(item.ticker);
              const isWatched = watchSet.has(item.ticker);
              const sparkColor = !isPos
                ? "#fb7185"
                : item.setup === "breakout"
                  ? "#38bdf8"
                  : "#34d399";

              return (
                <div
                  key={item.ticker}
                  onClick={() => setSelectedItem(item)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedItem(item);
                    }
                  }}
                  className="rounded-lg border border-white/[0.06] bg-[#080b11]/65 hover:bg-white/[0.04] px-3 py-2 space-y-1.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlist(item.ticker);
                        }}
                        aria-label={isWatched ? `Quitar ${item.ticker} de Watchlist` : `Seguir ${item.ticker}`}
                        className="p-0.5 text-zinc-500 hover:text-amber-300 shrink-0"
                      >
                        <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-amber-300 text-amber-300" : ""}`} />
                      </button>
                      <span className="font-mono text-xs font-bold text-white">{item.ticker}</span>
                      {isOwned && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">
                          Cartera
                        </span>
                      )}
                      {item.setup === "pullback" && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded border border-emerald-400/30 bg-emerald-500/12 text-emerald-300 font-medium">
                          Pullback
                        </span>
                      )}
                      {item.setup === "breakout" && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded border border-sky-400/30 bg-sky-500/12 text-sky-300 font-medium">
                          Breakout
                        </span>
                      )}
                      {item.relVolume != null && item.relVolume >= 1.3 && (
                        <span className="text-[9px] px-1 py-0.5 rounded bg-violet-500/15 text-violet-300 font-mono tabular-nums">
                          Vol {formatDecimalEs(item.relVolume, 1)}x
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <MiniSparkline values={item.sparkline} color={sparkColor} />
                      <div className="text-right font-mono tabular-nums">
                        <span className="block text-xs font-semibold text-white leading-tight">
                          ${item.price != null ? formatDecimalEs(item.price, 2) : "—"}
                        </span>
                        <span
                          className={`block text-[10px] leading-tight ${
                            isPos ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {formatPercentEs(item.change1dPct, 2, true)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-zinc-400 pt-0.5 border-t border-white/[0.04]">
                    <span>
                      50d:{" "}
                      <span className="text-sky-300">{formatPercentEs(item.distSma50Pct, 1, true)}</span>
                    </span>
                    <span>
                      200d:{" "}
                      <span className="text-zinc-200">{formatPercentEs(item.distSma200Pct, 1, true)}</span>
                    </span>
                    <span>
                      RSI:{" "}
                      <span className="text-white">
                        {item.rsi14 != null ? formatDecimalEs(item.rsi14, 1) : "—"}
                      </span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 ${
                        item.earningsWarning ? "text-rose-400 font-semibold" : "text-zinc-400"
                      }`}
                    >
                      <Calendar className="w-2.5 h-2.5 opacity-75" aria-hidden="true" />
                      {item.daysToEarnings != null ? `${item.daysToEarnings}d` : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Vista ESCRITORIO: Tabla institucional (>= md) */}
        {data && filteredItems.length > 0 && (
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[10.5px] font-mono uppercase text-zinc-500">
                  <th className="py-2 pr-2 font-medium">Activo</th>
                  <th className="py-2 px-2 font-medium">Setup</th>
                  <th className="py-2 px-2 font-medium">28d</th>
                  <th className="py-2 px-2 font-medium text-right">Precio</th>
                  <th className="py-2 px-2 font-medium text-right">vs SMA 50</th>
                  <th className="py-2 px-2 font-medium text-right">vs SMA 200</th>
                  <th className="py-2 px-2 font-medium text-right">RSI (14)</th>
                  <th className="py-2 px-2 font-medium text-right">Earnings</th>
                  <th className="py-2 pl-2 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {filteredItems.map((item) => {
                  const isPos = (item.change1dPct ?? 0) >= 0;
                  const isOwned = ownedSet.has(item.ticker);
                  const isWatched = watchSet.has(item.ticker);
                  const sparkColor = !isPos
                    ? "#fb7185"
                    : item.setup === "breakout"
                      ? "#38bdf8"
                      : "#34d399";

                  return (
                    <tr
                      key={item.ticker}
                      onClick={() => setSelectedItem(item)}
                      className="hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <td className="py-2 pr-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleWatchlist(item.ticker);
                            }}
                            aria-label={isWatched ? `Quitar ${item.ticker} de Watchlist` : `Seguir ${item.ticker}`}
                            className="p-0.5 text-zinc-500 hover:text-amber-300"
                          >
                            <Star className={`w-3.5 h-3.5 ${isWatched ? "fill-amber-300 text-amber-300" : ""}`} />
                          </button>
                          <span className="font-mono font-bold text-white">{item.ticker}</span>
                          {isOwned && (
                            <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">
                              Cartera
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <div className="inline-flex items-center gap-1">
                          {item.setup === "pullback" ? (
                            <span className="px-1.5 py-0.5 rounded border border-emerald-400/30 bg-emerald-500/12 text-emerald-300 text-[10.5px] font-medium">
                              Pullback
                            </span>
                          ) : item.setup === "breakout" ? (
                            <span className="px-1.5 py-0.5 rounded border border-sky-400/30 bg-sky-500/12 text-sky-300 text-[10.5px] font-medium">
                              Breakout
                            </span>
                          ) : (
                            <span className="text-zinc-500 text-[10.5px]">Seguimiento</span>
                          )}
                          {item.relVolume != null && item.relVolume >= 1.3 && (
                            <span
                              title="Volumen de la última sesión frente a la media de 20 sesiones"
                              className="px-1 py-0.5 rounded bg-violet-500/15 text-violet-300 text-[9.5px] font-mono tabular-nums"
                            >
                              {formatDecimalEs(item.relVolume, 1)}x
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-2">
                        <MiniSparkline values={item.sparkline} color={sparkColor} />
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        <span className="text-white font-semibold">
                          ${item.price != null ? formatDecimalEs(item.price, 2) : "—"}
                        </span>
                        <span
                          className={`ml-1.5 text-[10.5px] ${
                            isPos ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {formatPercentEs(item.change1dPct, 1, true)}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-sky-300">
                        {formatPercentEs(item.distSma50Pct, 1, true)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(item.distSma200Pct, 1, true)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-white">
                        {item.rsi14 != null ? formatDecimalEs(item.rsi14, 1) : "—"}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        {item.daysToEarnings != null ? (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] ${
                              item.earningsWarning
                                ? "bg-rose-500/15 text-rose-300 border border-rose-400/30 font-semibold"
                                : "text-zinc-300"
                            }`}
                          >
                            {item.daysToEarnings}d
                          </span>
                        ) : (
                          <span className="text-zinc-500">—</span>
                        )}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedItem(item);
                            }}
                            className="px-2 py-1 rounded-md border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 text-[10.5px] whitespace-nowrap transition-colors"
                          >
                            Gráfico / Stop
                          </button>
                          {onSelectStock && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectStock(item.ticker);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-purple-400/30 bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 text-[10.5px] transition-colors"
                            >
                              <BarChart3 className="w-3 h-3" aria-hidden="true" />
                              <span>Fundam.</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-[10px] text-zinc-500 pt-1">
          Pullback: precio &gt; SMA200, distancia a SMA50 entre -2,5% y +3%, RSI 32–58 · Breakout: tendencia alcista a ≤5% del máximo de 52s. Pulsa una fila para abrir gráfico y calculadora de Stop Loss.
        </p>
        </div>
      </section>

      <RadarSetupDrawer
        item={selectedItem}
        isWatchlisted={selectedItem ? watchSet.has(selectedItem.ticker) : false}
        onToggleWatchlist={toggleWatchlist}
        onClose={() => setSelectedItem(null)}
        onOpenFundamentals={onSelectStock}
      />
    </div>
  );
}
