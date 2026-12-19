"use client";

import ModalPortal from "@/components/ui/ModalPortal";

import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { X, Target, Calendar, Minimize2, SlidersHorizontal, RotateCcw, Check } from "lucide-react";
import { T212Position } from "@/types/trading212";
import { formatEur, formatPct, formatUsd, cleanTicker } from "@/lib/utils";
import MotionPanel from "@/components/ui/MotionPanel";
import { useLiveAssetQuote } from "@/lib/useLiveAssetQuote";
import InteractiveTradingViewChart, {
  CandleData,
  ChartIndicatorConfig,
  DEFAULT_CHART_INDICATORS,
  MA_META,
} from "./InteractiveTradingViewChart";

interface AssetDetailDrawerProps {
  position: T212Position | null;
  onClose: () => void;
  marketOnly?: boolean;
}

type TimeframeOption = "15M" | "1H" | "DAY" | "WEEK";
type ChartMode = "line" | "candles";

const TIMEFRAMES: { id: TimeframeOption; label: string }[] = [
  { id: "15M", label: "15m" },
  { id: "1H", label: "1h" },
  { id: "DAY", label: "1D" },
  { id: "WEEK", label: "1S" },
];

const INDICATORS_STORAGE_KEY = "tv-chart-indicators-v1";

function loadSavedIndicators(): ChartIndicatorConfig {
  if (typeof window === "undefined") return DEFAULT_CHART_INDICATORS;
  try {
    const raw = window.localStorage.getItem(INDICATORS_STORAGE_KEY);
    if (!raw) return DEFAULT_CHART_INDICATORS;
    const parsed = JSON.parse(raw);
    return {
      volume: typeof parsed.volume === "boolean" ? parsed.volume : DEFAULT_CHART_INDICATORS.volume,
      sma50: typeof parsed.sma50 === "boolean" ? parsed.sma50 : DEFAULT_CHART_INDICATORS.sma50,
      sma200: typeof parsed.sma200 === "boolean" ? parsed.sma200 : DEFAULT_CHART_INDICATORS.sma200,
      ema150: typeof parsed.ema150 === "boolean" ? parsed.ema150 : DEFAULT_CHART_INDICATORS.ema150,
      ema200: typeof parsed.ema200 === "boolean" ? parsed.ema200 : DEFAULT_CHART_INDICATORS.ema200,
    };
  } catch {
    return DEFAULT_CHART_INDICATORS;
  }
}

export default function AssetDetailDrawer({ position, onClose, marketOnly = false }: AssetDetailDrawerProps) {
  const [timeframe, setTimeframe] = useState<TimeframeOption>("DAY");
  const [chartMode, setChartMode] = useState<ChartMode>("candles");
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [indicators, setIndicators] = useState<ChartIndicatorConfig>(loadSavedIndicators);
  const [indicatorsOpen, setIndicatorsOpen] = useState<boolean>(false);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const popoverRef = useRef<HTMLDivElement>(null);

  const toggleIndicator = (key: keyof ChartIndicatorConfig) => {
    setIndicators((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(INDICATORS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const activeIndicatorCount = Object.values(indicators).filter(Boolean).length;

  const rawTicker = position?.ticker || "";
  const ticker = cleanTicker(rawTicker);

  // Cerrar popover de indicadores al hacer clic fuera
  useEffect(() => {
    if (!indicatorsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIndicatorsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [indicatorsOpen]);

  // Resetear estado interno al cambiar de activo o cerrar
  useEffect(() => {
    setTimeframe("DAY");
    setChartMode("candles");
    setIsExpanded(false);
    setIndicatorsOpen(false);
  }, [position?.ticker]);

  // Bloquear scroll de fondo y cerrar con Escape mientras el drawer esté abierto
  useEffect(() => {
    if (!position) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (indicatorsOpen) {
          setIndicatorsOpen(false);
        } else if (isExpanded && !marketOnly) {
          setIsExpanded(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [position, isExpanded, indicatorsOpen, marketOnly, onClose]);

  const { data, isLoading } = useQuery({
    queryKey: ["asset-details", ticker, timeframe],
    queryFn: async () => {
      if (!ticker) return null;
      const res = await fetch(`/api/asset/details?ticker=${encodeURIComponent(ticker)}&timeframe=${timeframe}`);
      if (!res.ok) throw new Error("Error cargando detalles del activo");
      return res.json();
    },
    enabled: Boolean(ticker && position),
    staleTime: 60 * 1000,
  });

  const { livePrice } = useLiveAssetQuote(ticker, Boolean(ticker && position));

  if (!position) return null;

  const candles: CandleData[] = data?.candles || [];
  const stats = data?.stats;

  // Divisa nativa del activo (USD para acciones de EE.UU. como NVDA/AVGO, EUR para ETFs como IUSQ)
  const currency: string = data?.currency || "N/D";

  // Formateador condicional por divisa para cotizaciones
  const formatAssetPrice = (val: number | null | undefined, decimals = 2) => {
    if (val === null || val === undefined || isNaN(val)) return "N/D";
    return currency === "USD" ? formatUsd(val) : currency === "EUR" ? formatEur(val) : `${val.toFixed(decimals)} ${currency}`;
  };

  // Precio actual del activo en su divisa nativa
  const currentAssetPrice = data?.currentPrice ?? (marketOnly ? position.currentPrice :
    data?.eurPerUnit > 0 ? position.currentPrice / data.eurPerUnit : NaN);

  // Precio medio de compra por acción en la divisa correspondiente (Intrinsic / Average purchase price)
  const averageBuyPrice = position.averagePrice;

  // Cálculos de posición propia (SIEMPRE EN EUROS € para el balance de cartera)
  const totalCost = position.totalCost !== undefined && position.totalCost > 0
    ? position.totalCost
    : position.quantity * position.averagePrice;
  const currentPriceInEur = data?.currentPriceEur || position.currentPrice;
  const myValue = position.currentValue || position.quantity * currentPriceInEur;
  const myPpl = myValue - totalCost;
  const myPplPct = totalCost > 0 ? (myPpl / totalCost) * 100 : 0;
  const isPos = myPpl >= 0;

  // Target price de Wall Street y potencial
  const targetPrice = stats?.targetMeanPrice;
  const upsidePct = targetPrice && currentAssetPrice > 0
    ? Number((((targetPrice - currentAssetPrice) / currentAssetPrice) * 100).toFixed(1))
    : null;

  // Rango 52 semanas
  const high52 = stats?.fiftyTwoWeekHigh;
  const low52 = stats?.fiftyTwoWeekLow;
  let range52Pct = 50;
  if (high52 && low52 && high52 > low52 && currentAssetPrice) {
    range52Pct = Math.max(0, Math.min(100, Math.round(((currentAssetPrice - low52) / (high52 - low52)) * 100)));
  }

  const dailyChangePct = position.dailyChangePct ?? 0;
  const isDailyPos = dailyChangePct >= 0;

  // 1. MODO EXPANDIDO / PANTALLA COMPLETA TRADINGVIEW
  if (isExpanded || marketOnly) {
    const indicatorRows: {
      key: keyof ChartIndicatorConfig;
      label: string;
      short: string;
      color: string;
      dashed?: boolean;
    }[] = [
      { key: "volume", label: "Volumen", short: "Vol", color: "#64748b" },
      { key: "sma50", label: MA_META.sma50.label, short: MA_META.sma50.short, color: MA_META.sma50.color },
      { key: "sma200", label: MA_META.sma200.label, short: MA_META.sma200.short, color: MA_META.sma200.color },
      { key: "ema150", label: MA_META.ema150.label, short: MA_META.ema150.short, color: MA_META.ema150.color },
      { key: "ema200", label: MA_META.ema200.label, short: MA_META.ema200.short, color: MA_META.ema200.color, dashed: true },
    ];

    return (
      <ModalPortal>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Gráfico expandido de ${ticker}`}
          className="fixed inset-0 z-[120] flex flex-col bg-[#070a10] pt-[max(8px,env(safe-area-inset-top))] pb-[max(8px,env(safe-area-inset-bottom))] px-2 sm:p-3.5 sm:pt-[max(14px,env(safe-area-inset-top))] landscape:p-1.5 font-mono text-zinc-100 select-none overflow-hidden h-[100dvh] max-h-[100dvh]"
          onClick={(e) => e.stopPropagation()}
        >
        {/* Cabecera superior limpia en 2 filas compactas (móvil) / 1-2 filas (desktop) */}
        <div className="flex flex-col gap-1.5 pb-2 landscape:pb-1 border-b border-white/[0.06] shrink-0">
          {/* Fila 1: Identidad + precio + cerrar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-base sm:text-lg font-bold text-white tracking-tight shrink-0">
                {ticker}
              </span>
              <span className="text-xs sm:text-sm font-bold tabular-nums text-white shrink-0">
                {formatAssetPrice(currentAssetPrice)}
              </span>
              <span
                className={`text-[11px] font-semibold tabular-nums truncate ${
                  isDailyPos ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {isDailyPos ? "+" : ""}
                {dailyChangePct.toFixed(2)}%
              </span>
            </div>

            <button
              type="button"
              onClick={() => (marketOnly ? onClose() : setIsExpanded(false))}
              className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              title={marketOnly ? "Cerrar gráfico" : "Volver a la ficha reducida"}
              aria-label={marketOnly ? "Cerrar gráfico" : "Minimizar gráfico"}
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Fila 2: Controles TradingView (sin sobrecargar móvil) */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5">
              {/* Selector de intervalo de vela */}
              <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[11px]">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setTimeframe(tf.id)}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      timeframe === tf.id
                        ? "bg-white/[0.14] text-white font-bold"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>

              {/* Velas / Línea */}
              <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[11px]">
                <button
                  type="button"
                  onClick={() => setChartMode("candles")}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    chartMode === "candles"
                      ? "bg-white/[0.14] text-white font-bold"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Velas
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("line")}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    chartMode === "line"
                      ? "bg-white/[0.14] text-white font-bold"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Línea
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {/* Desktop: chips inline de indicadores */}
              <div className="hidden md:inline-flex items-center gap-1">
                {indicatorRows.map((ind) => {
                  const active = indicators[ind.key];
                  return (
                    <button
                      key={ind.key}
                      type="button"
                      onClick={() => toggleIndicator(ind.key)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                        active
                          ? "bg-white/[0.08] border-white/[0.16] text-white"
                          : "bg-transparent border-white/[0.06] text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      <span
                        className="inline-block w-2.5 h-[2px] rounded-full"
                        style={{
                          backgroundColor: ind.dashed ? "transparent" : ind.color,
                          borderTop: ind.dashed ? `2px dashed ${ind.color}` : undefined,
                          opacity: active ? 1 : 0.4,
                        }}
                      />
                      <span>{ind.short}</span>
                    </button>
                  );
                })}
              </div>

              {/* Móvil: botón compacto de Indicadores con popover limpio */}
              <div ref={popoverRef} className="relative md:hidden">
                <button
                  type="button"
                  onClick={() => setIndicatorsOpen((o) => !o)}
                  aria-expanded={indicatorsOpen}
                  aria-label="Configurar indicadores técnicos"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                    indicatorsOpen || activeIndicatorCount > 0
                      ? "bg-white/[0.07] border-white/[0.14] text-zinc-100"
                      : "bg-white/[0.03] border-white/[0.06] text-zinc-400"
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3 text-sky-400" aria-hidden="true" />
                  <span>MA</span>
                  {activeIndicatorCount > 0 && (
                    <span className="text-[10px] text-sky-300 tabular-nums">
                      ({activeIndicatorCount})
                    </span>
                  )}
                </button>

                {indicatorsOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-white/[0.1] bg-[#0e131f] p-1.5 shadow-2xl z-30 space-y-0.5 font-sans">
                    <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-zinc-400 font-medium">
                      Indicadores
                    </div>
                    {indicatorRows.map((ind) => {
                      const active = indicators[ind.key];
                      return (
                        <button
                          key={ind.key}
                          type="button"
                          onClick={() => toggleIndicator(ind.key)}
                          aria-pressed={active}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs transition-colors ${
                            active
                              ? "bg-white/[0.07] text-white"
                              : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                          }`}
                        >
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="inline-block w-3.5 h-[2px] rounded-full shrink-0"
                              style={{
                                backgroundColor: ind.dashed ? "transparent" : ind.color,
                                borderTop: ind.dashed ? `2px dashed ${ind.color}` : undefined,
                              }}
                            />
                            <span className="font-mono text-[11px]">{ind.label}</span>
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Botón Ajustar (reset zoom/pan) */}
              <button
                type="button"
                onClick={() => setResetSignal((n) => n + 1)}
                title="Ajustar vista al rango reciente"
                aria-label="Ajustar zoom del gráfico"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-[11px] text-zinc-300 hover:text-white transition-colors"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span className="hidden sm:inline">Ajustar</span>
              </button>
            </div>
          </div>
        </div>

        {/* Gráfico TradingView ocupando TODO el espacio vertical sin desbordar */}
        <div className="flex-1 mt-1.5 min-h-0 h-full overflow-hidden">
          {isLoading ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500 animate-pulse font-mono">
              Descargando cotizaciones OHLC de {ticker}...
            </div>
          ) : candles.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500 font-mono">
              Sin datos de cotización disponibles
            </div>
          ) : (
            <InteractiveTradingViewChart
              candles={candles}
              currentPrice={livePrice ?? currentAssetPrice}
              livePrice={livePrice}
              chartMode={chartMode}
              timeframe={timeframe}
              currency={currency}
              technicalLevels={stats?.technicalLevels}
              isExpanded={true}
              indicators={indicators}
              resetSignal={resetSignal}
              onToggleExpand={() => (marketOnly ? onClose() : setIsExpanded(false))}
            />
          )}
        </div>
      </div>
      </ModalPortal>
    );
  }

  // 2. MODO RESUMIDO DE FICHA TÉCNICA (DRAWER ESTÁNDAR)
  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[120] h-[100dvh] flex items-center justify-center pt-[max(16px,calc(env(safe-area-inset-top)+8px))] pb-[max(12px,env(safe-area-inset-bottom))] px-3 sm:p-4 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      >
      <MotionPanel variant="sheet" className="w-full max-w-lg max-h-full flex flex-col">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Detalle de ${ticker}`}
          className="w-full bg-[#0e131f] border border-white/[0.1] rounded-2xl p-4 sm:p-5 shadow-2xl overflow-y-auto overscroll-contain max-h-full font-mono text-xs text-zinc-100 space-y-4"
          onClick={(e) => e.stopPropagation()}
        >
        {/* Header de la Ficha Técnica */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.06]">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base sm:text-lg font-bold tracking-tight text-white">{ticker}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300 border border-white/[0.08]">
                {position.broker === "REVOLUT" ? "Revolut" : "Trading 212"}
              </span>
              {position.nextEarningsDate && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 flex items-center gap-1">
                  <Calendar className="w-2.5 h-2.5" />
                  <span>{position.nextEarningsDate}</span>
                </span>
              )}
            </div>
            <p className="text-zinc-400 text-[11px] font-sans truncate max-w-[280px] mt-0.5">
              {stats?.name || position.name || ticker}
            </p>
          </div>

          <div className="text-right">
            <div className="text-base sm:text-lg font-bold tabular-nums text-white">
              {formatAssetPrice(currentAssetPrice)}
            </div>
            <div className={`text-[11px] tabular-nums font-bold ${isDailyPos ? "text-emerald-400" : "text-rose-400"}`}>
              {isDailyPos ? "+" : ""}{dailyChangePct.toFixed(2)}% hoy
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del activo"
            className="w-7 h-7 -mr-1 -mt-1 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Resumen de tu posición en esta acción:
            - Acciones y precio medio en su divisa nativa ($/acc o €/acc)
            - Valor actual, coste total e importe de beneficio en EUROS (€) */}
        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] text-center">
          <div>
            <span className="text-[10px] text-zinc-500 block">En Cartera</span>
            <span className="font-bold tabular-nums text-zinc-200">{position.quantity} acc</span>
            <span className="text-[9px] text-zinc-400 block mt-0.5">
              {formatEur(averageBuyPrice)}/acc · coste EUR
            </span>
          </div>

          <div>
            <span className="text-[10px] text-zinc-500 block">Valor Actual</span>
            <span className="font-bold tabular-nums text-zinc-100">{formatEur(myValue)}</span>
            <span className="text-[9px] text-zinc-500 block mt-0.5">
              Coste: {formatEur(totalCost)}
            </span>
          </div>

          <div>
            <span className="text-[10px] text-zinc-500 block">Tu Beneficio</span>
            <span className={`font-bold tabular-nums ${isPos ? "text-profit" : "text-loss"}`}>
              {formatEur(myPpl, true)}
            </span>
            <span className={`text-[9px] tabular-nums block mt-0.5 ${isPos ? "text-profit/80" : "text-loss/80"}`}>
              {formatPct(myPplPct, true)}
            </span>
          </div>
        </div>

        {/* Barra de Controles: Selector de Timeframe y Selector de Modo (Sin emojis) */}
        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          {/* Selector de Modo */}
          <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[10px]">
            <button
              onClick={() => setChartMode("line")}
              className={`px-2.5 py-1 rounded transition-colors ${
                chartMode === "line" ? "bg-white/[0.12] text-white font-bold" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Línea
            </button>
            <button
              onClick={() => setChartMode("candles")}
              className={`px-2.5 py-1 rounded transition-colors ${
                chartMode === "candles" ? "bg-white/[0.12] text-white font-bold" : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Velas
            </button>
          </div>

          {/* Selector Temporal */}
          <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[10px]">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`px-2 py-1 rounded transition-colors ${
                  timeframe === tf.id ? "bg-white/[0.12] text-white font-bold" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Gráfico Profesional Interactivo TradingView (Botón explícito para expandir) */}
        <div className="w-full relative group">
          {isLoading ? (
            <div className="h-[240px] sm:h-[260px] flex items-center justify-center text-xs text-zinc-500 animate-pulse font-mono border border-white/[0.04] rounded-xl bg-[#070a10]">
              Descargando cotizaciones OHLC de {ticker}...
            </div>
          ) : candles.length === 0 ? (
            <div className="h-[240px] sm:h-[260px] flex items-center justify-center text-xs text-zinc-500 font-mono border border-white/[0.04] rounded-xl bg-[#070a10]">
              Sin datos de cotización disponibles
            </div>
          ) : (
            <InteractiveTradingViewChart
              candles={candles}
              currentPrice={livePrice ?? currentAssetPrice}
              livePrice={livePrice}
              chartMode={chartMode}
              timeframe={timeframe}
              currency={currency}
              technicalLevels={stats?.technicalLevels}
              isExpanded={false}
              indicators={indicators}
              onToggleExpand={() => setIsExpanded(true)}
            />
          )}
        </div>

        {/* Métricas Fundamentales & Wall Street */}
        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-2.5">
          <div className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Target className="w-3 h-3 text-amber-400" />
              <span>Consenso de Wall Street</span>
            </span>
            {stats?.recommendation && stats.recommendation !== "N/D" && (
              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                {stats.recommendation}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-1">
            <div className="p-2 rounded bg-white/[0.02] border border-white/[0.04]">
              <span className="text-[9px] text-zinc-500 block">Precio Objetivo</span>
              <span className="font-bold text-zinc-100 tabular-nums">
                {targetPrice ? formatAssetPrice(targetPrice) : "N/D"}
              </span>
              {upsidePct !== null && (
                <span className={`text-[9px] block mt-0.5 ${upsidePct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                  {upsidePct >= 0 ? `+${upsidePct}%` : `${upsidePct}%`}
                </span>
              )}
            </div>

            <div className="p-2 rounded bg-white/[0.02] border border-white/[0.04]">
              <span className="text-[9px] text-zinc-500 block">Forward P/E</span>
              <span className="font-bold text-zinc-200 tabular-nums">
                {stats?.forwardPE ? `${stats.forwardPE}x` : "N/D"}
              </span>
            </div>

            <div className="p-2 rounded bg-white/[0.02] border border-white/[0.04]">
              <span className="text-[9px] text-zinc-500 block" title="Beta suministrada por Yahoo Finance; puede usar una ventana o referencia distinta al cálculo de Fundamentales. No equivale a volatilidad.">Beta · proveedor</span>
              <span className="font-bold text-zinc-200 tabular-nums">
                {stats?.beta != null ? stats.beta.toFixed(2) : "N/D"}
              </span>
            </div>

            <div className="p-2 rounded bg-white/[0.02] border border-white/[0.04]">
              <span className="text-[9px] text-zinc-500 block">Resultados (Q3/Q4)</span>
              <span className="font-bold text-amber-300">
                {position.nextEarningsDate || "N/D"}
              </span>
            </div>
          </div>

          {/* Rango 52 Semanas */}
          {high52 && low52 && (
            <div className="pt-2 border-t border-white/[0.04] space-y-1">
              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                <span>Rango 52 semanas</span>
                <span className="text-zinc-300 tabular-nums">
                  {formatAssetPrice(low52)} - {formatAssetPrice(high52)}
                </span>
              </div>
              <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden relative">
                <div
                  style={{ width: `${range52Pct}%` }}
                  className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 rounded-full"
                />
              </div>
            </div>
          )}

          {/* Niveles Técnicos Institucionales Verificados */}
          {stats?.technicalLevels && (stats.technicalLevels.support || stats.technicalLevels.resistance) && (
            <div className="pt-2 border-t border-white/[0.04] grid grid-cols-2 gap-2 text-[10px]">
              {stats.technicalLevels.support && (
                <div className="p-1.5 rounded bg-emerald-500/5 border border-emerald-500/15 flex items-center justify-between">
                  <span className="text-zinc-400">Suelo (SMA 200)</span>
                  <span className="font-bold text-emerald-400 tabular-nums">{formatAssetPrice(stats.technicalLevels.support)}</span>
                </div>
              )}
              {stats.technicalLevels.resistance && (
                <div className="p-1.5 rounded bg-rose-500/5 border border-rose-500/15 flex items-center justify-between">
                  <span className="text-zinc-400">Techo Analistas</span>
                  <span className="font-bold text-rose-400 tabular-nums">{formatAssetPrice(stats.technicalLevels.resistance)}</span>
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </MotionPanel>
      </div>
    </ModalPortal>
  );
}
