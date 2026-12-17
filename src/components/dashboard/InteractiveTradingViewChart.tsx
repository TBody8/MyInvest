"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  TrackingModeExitMode,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type SeriesType,
  type UTCTimestamp,
} from "lightweight-charts";
import { Maximize2 } from "lucide-react";
import {
  computeEmaSeries,
  computePivotSupportResistance,
  computeSmaSeries,
  computeStrictTrendlines,
} from "@/lib/technicalIndicators";

export interface CandleData {
  timestamp: number;
  date: string;
  fullDate: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface ChartIndicatorConfig {
  volume: boolean;
  sma50: boolean;
  sma200: boolean;
  ema150: boolean;
  ema200: boolean;
}

export const DEFAULT_CHART_INDICATORS: ChartIndicatorConfig = {
  volume: true,
  sma50: true,
  sma200: true,
  ema150: false,
  ema200: false,
};

export const MA_META = {
  sma50: { label: "SMA 50", short: "SMA50", color: "#38bdf8", dashed: false },
  sma200: { label: "SMA 200", short: "SMA200", color: "#f59e0b", dashed: false },
  ema150: { label: "EMA 150", short: "EMA150", color: "#a78bfa", dashed: false },
  ema200: { label: "EMA 200", short: "EMA200", color: "#fb923c", dashed: true },
} as const;

interface InteractiveTradingViewChartProps {
  candles: CandleData[];
  currentPrice: number;
  livePrice?: number | null;
  chartMode: "candles" | "line";
  timeframe?: string;
  currency?: string;
  technicalLevels?: {
    support?: number | null;
    resistance?: number | null;
    source?: string;
  } | null;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  indicators?: ChartIndicatorConfig;
  resetSignal?: number;
  showPivotLevels?: boolean;
  showTrendlines?: boolean;
}

interface HudReadout {
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
  sma50?: number;
  sma200?: number;
  ema150?: number;
  ema200?: number;
}

function getDefaultVisibleBars(timeframe: string, isExpanded: boolean): number {
  const tf = timeframe.toUpperCase();
  if (tf === "15M") return isExpanded ? 85 : 55;
  if (tf === "1H") return isExpanded ? 95 : 60;
  if (tf === "WEEK" || tf === "TODO" || tf === "ALL") return isExpanded ? 104 : 78;
  return isExpanded ? 95 : 65; // DAY / 1D / 1M / 1A
}

function formatHudPrice(val: number, currency: string): string {
  const formatted = val.toLocaleString("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (currency === "USD") return `$${formatted}`;
  if (currency === "EUR") return `${formatted} €`;
  return formatted;
}

function formatCompactVol(vol: number): string {
  if (vol >= 1e9) return `${(vol / 1e9).toFixed(1).replace(".", ",")}B`;
  if (vol >= 1e6) return `${(vol / 1e6).toFixed(1).replace(".", ",")}M`;
  if (vol >= 1e3) return `${(vol / 1e3).toFixed(0)}K`;
  return String(Math.round(vol));
}

export default function InteractiveTradingViewChart({
  candles,
  livePrice = null,
  chartMode,
  timeframe = "DAY",
  currency = "USD",
  technicalLevels,
  isExpanded = false,
  onToggleExpand,
  indicators = DEFAULT_CHART_INDICATORS,
  resetSignal = 0,
  showPivotLevels = false,
  showTrendlines = false,
}: InteractiveTradingViewChartProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const lastCandleRef = useRef<{
    time: UTCTimestamp;
    open: number;
    high: number;
    low: number;
    close: number;
  } | null>(null);
  const [hud, setHud] = useState<HudReadout | null>(null);

  // Ordenar y deduplicar por timestamp en segundos (requisito estricto de lightweight-charts)
  const normalizedCandles = useMemo(() => {
    const bySec = new Map<number, CandleData>();
    for (const c of candles) {
      if (
        !Number.isFinite(c.timestamp) ||
        !Number.isFinite(c.open) ||
        !Number.isFinite(c.high) ||
        !Number.isFinite(c.low) ||
        !Number.isFinite(c.close)
      ) {
        continue;
      }
      const sec = Math.floor(c.timestamp / 1000);
      bySec.set(sec, c);
    }
    return Array.from(bySec.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, c]) => c);
  }, [candles]);

  const maData = useMemo(() => {
    const sma50 = computeSmaSeries(normalizedCandles, 50);
    const sma200 = computeSmaSeries(normalizedCandles, 200);
    const ema150 = computeEmaSeries(normalizedCandles, 150);
    const ema200 = computeEmaSeries(normalizedCandles, 200);

    const toMap = (pts: { time: number; value: number }[]) => {
      const m = new Map<number, number>();
      for (const p of pts) m.set(p.time, p.value);
      return m;
    };

    return {
      sma50,
      sma200,
      ema150,
      ema200,
      maps: {
        sma50: toMap(sma50),
        sma200: toMap(sma200),
        ema150: toMap(ema150),
        ema200: toMap(ema200),
      },
    };
  }, [normalizedCandles]);

  const latestHud = useMemo<HudReadout | null>(() => {
    if (normalizedCandles.length === 0) return null;
    const last = normalizedCandles[normalizedCandles.length - 1];
    const t = Math.floor(last.timestamp / 1000);
    return {
      open: last.open,
      high: last.high,
      low: last.low,
      close: last.close,
      volume: last.volume,
      sma50: maData.maps.sma50.get(t),
      sma200: maData.maps.sma200.get(t),
      ema150: maData.maps.ema150.get(t),
      ema200: maData.maps.ema200.get(t),
    };
  }, [normalizedCandles, maData]);

  useEffect(() => {
    setHud(latestHud);
  }, [latestHud]);

  // Crear y gestionar instancia lightweight-charts
  useEffect(() => {
    const container = hostRef.current;
    if (!container || normalizedCandles.length === 0) return;

    const showVolume =
      indicators.volume &&
      normalizedCandles.some((c) => typeof c.volume === "number" && c.volume > 0);
    const isIntraday = timeframe.toUpperCase() === "15M" || timeframe.toUpperCase() === "1H";

    const chart = createChart(container, {
      width: container.clientWidth || 360,
      height: container.clientHeight || (isExpanded ? 480 : 240),
      layout: {
        background: { type: ColorType.Solid, color: "#070a10" },
        textColor: "#94a3b8",
        fontFamily: "var(--font-mono), ui-monospace, SFMono-Regular, monospace",
        fontSize: 11,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.035)" },
        horzLines: { color: "rgba(255, 255, 255, 0.045)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(148, 163, 184, 0.35)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#1e293b",
        },
        horzLine: {
          color: "rgba(148, 163, 184, 0.35)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#1e293b",
        },
      },
      rightPriceScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        scaleMargins: {
          top: isExpanded ? 0.14 : 0.12,
          bottom: showVolume ? 0.22 : 0.08,
        },
      },
      timeScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        timeVisible: isIntraday,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: isExpanded ? 7 : 6,
        minBarSpacing: 1.5,
        fixLeftEdge: false,
        fixRightEdge: false,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
        mouseWheel: true,
        pinch: true,
      },
      kineticScroll: {
        touch: true,
        mouse: true,
      },
      trackingMode: {
        exitMode: TrackingModeExitMode.OnTouchEnd,
      },
      localization: {
        locale: "es-ES",
        priceFormatter: (p: number) => formatHudPrice(p, currency),
      },
    });

    chartRef.current = chart;

    // 1. Serie principal (Velas o Línea/Área)
    let mainSeries: ISeriesApi<SeriesType>;
    if (chartMode === "candles") {
      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#10b981",
        downColor: "#f43f5e",
        wickUpColor: "#10b981",
        wickDownColor: "#f43f5e",
        borderVisible: false,
      });
      candleSeries.setData(
        normalizedCandles.map((c) => ({
          time: Math.floor(c.timestamp / 1000) as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      mainSeries = candleSeries;
    } else {
      const areaSeries = chart.addSeries(AreaSeries, {
        lineColor: "#38bdf8",
        topColor: "rgba(56, 189, 248, 0.22)",
        bottomColor: "rgba(56, 189, 248, 0.0)",
        lineWidth: 2,
      });
      areaSeries.setData(
        normalizedCandles.map((c) => ({
          time: Math.floor(c.timestamp / 1000) as UTCTimestamp,
          value: c.close,
        })),
      );
      mainSeries = areaSeries;
    }

    mainSeriesRef.current = mainSeries;
    const tail = normalizedCandles[normalizedCandles.length - 1];
    lastCandleRef.current = tail
      ? {
          time: Math.floor(tail.timestamp / 1000) as UTCTimestamp,
          open: tail.open,
          high: tail.high,
          low: tail.low,
          close: tail.close,
        }
      : null;

    // Líneas opcionales de soporte/resistencia (explícitas o calculadas por pivotes)
    const pivotSR = showPivotLevels ? computePivotSupportResistance(normalizedCandles) : null;
    const supportPrice = technicalLevels?.support ?? pivotSR?.support?.price ?? null;
    const resistancePrice = technicalLevels?.resistance ?? pivotSR?.resistance?.price ?? null;

    if (supportPrice) {
      mainSeries.createPriceLine({
        price: supportPrice,
        color: "rgba(52, 211, 153, 0.38)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        axisLabelColor: "#111827",
        axisLabelTextColor: "#6ee7b7",
        title: "Suelo",
      });
    }
    if (resistancePrice) {
      mainSeries.createPriceLine({
        price: resistancePrice,
        color: "rgba(251, 113, 133, 0.38)",
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: true,
        axisLabelColor: "#111827",
        axisLabelTextColor: "#fda4af",
        title: "Techo",
      });
    }

    // Directrices de tendencia diagonales estrictas (solo si cumplen regla de no-perforación)
    if (showTrendlines) {
      const trendlines = computeStrictTrendlines(normalizedCandles);
      if (trendlines.rising && trendlines.rising.points.length >= 2) {
        const s = chart.addSeries(LineSeries, {
          color: "rgba(52, 211, 153, 0.55)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        s.setData(
          trendlines.rising.points.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          })),
        );
      }
      if (trendlines.falling && trendlines.falling.points.length >= 2) {
        const s = chart.addSeries(LineSeries, {
          color: "rgba(251, 113, 133, 0.55)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        });
        s.setData(
          trendlines.falling.points.map((p) => ({
            time: p.time as UTCTimestamp,
            value: p.value,
          })),
        );
      }
    }

    // 2. Volumen (histograma en el 18% inferior)
    if (showVolume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "volume",
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart.priceScale("volume").applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        normalizedCandles.map((c) => ({
          time: Math.floor(c.timestamp / 1000) as UTCTimestamp,
          value: c.volume ?? 0,
          color: c.close >= c.open ? "rgba(16, 185, 129, 0.28)" : "rgba(244, 63, 94, 0.28)",
        })),
      );
    }

    // 3. Medias móviles (SMA 50, SMA 200, EMA 150, EMA 200)
    const addMa = (
      enabled: boolean,
      points: { time: number; value: number }[],
      color: string,
      lineWidth: 1 | 2,
      dashed: boolean,
    ) => {
      if (!enabled || points.length === 0) return;
      const s = chart.addSeries(LineSeries, {
        color,
        lineWidth,
        lineStyle: dashed ? LineStyle.Dashed : LineStyle.Solid,
        crosshairMarkerVisible: false,
        lastValueVisible: false,
        priceLineVisible: false,
      });
      s.setData(
        points.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
        })),
      );
    };

    addMa(indicators.sma50, maData.sma50, MA_META.sma50.color, 1, false);
    addMa(indicators.sma200, maData.sma200, MA_META.sma200.color, 2, false);
    addMa(indicators.ema150, maData.ema150, MA_META.ema150.color, 1, false);
    addMa(indicators.ema200, maData.ema200, MA_META.ema200.color, 2, true);

    // 4. Ventana inicial cómoda (con todo el histórico libre a la izquierda para pan y zoom-out)
    const total = normalizedCandles.length;
    const visibleBars = getDefaultVisibleBars(timeframe, isExpanded);
    if (total > visibleBars) {
      chart.timeScale().setVisibleLogicalRange({
        from: total - visibleBars,
        to: total + 4,
      });
    } else {
      chart.timeScale().fitContent();
    }

    // 5. Crosshair -> actualizar leyenda OHLC + MAs arriba a la izquierda
    const candleBySec = new Map<number, CandleData>();
    for (const c of normalizedCandles) {
      candleBySec.set(Math.floor(c.timestamp / 1000), c);
    }

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== "number") {
        setHud(latestHud);
        return;
      }
      const c = candleBySec.get(param.time);
      if (!c) {
        setHud(latestHud);
        return;
      }
      setHud({
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
        sma50: maData.maps.sma50.get(param.time),
        sma200: maData.maps.sma200.get(param.time),
        ema150: maData.maps.ema150.get(param.time),
        ema200: maData.maps.ema200.get(param.time),
      });
    });

    // ResizeObserver para móvil / orientación apaisada / escritorio
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        chart.applyOptions({ width: Math.floor(width), height: Math.floor(height) });
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      lastCandleRef.current = null;
    };
  }, [
    normalizedCandles,
    chartMode,
    timeframe,
    currency,
    technicalLevels,
    isExpanded,
    indicators.volume,
    indicators.sma50,
    indicators.sma200,
    indicators.ema150,
    indicators.ema200,
    maData,
    latestHud,
    showPivotLevels,
    showTrendlines,
  ]);

  // Botón "Ajustar" desde la cabecera: recentrar rango cómodo
  useEffect(() => {
    if (resetSignal === 0 || !chartRef.current) return;
    const total = normalizedCandles.length;
    const visibleBars = getDefaultVisibleBars(timeframe, isExpanded);
    if (total > visibleBars) {
      chartRef.current.timeScale().setVisibleLogicalRange({
        from: total - visibleBars,
        to: total + 4,
      });
    } else {
      chartRef.current.timeScale().fitContent();
    }
    chartRef.current.priceScale("right").applyOptions({ autoScale: true });
  }, [resetSignal, normalizedCandles.length, timeframe, isExpanded]);

  // Actualización en vivo de la última vela/punto sin recrear el gráfico ni perder el zoom
  useEffect(() => {
    if (livePrice == null || !Number.isFinite(livePrice) || livePrice <= 0) return;
    const series = mainSeriesRef.current;
    const last = lastCandleRef.current;
    if (!series || !last) return;

    const updatedHigh = Math.max(last.high, livePrice);
    const updatedLow = Math.min(last.low, livePrice);
    lastCandleRef.current = {
      ...last,
      high: updatedHigh,
      low: updatedLow,
      close: livePrice,
    };

    try {
      if (chartMode === "candles") {
        series.update({
          time: last.time,
          open: last.open,
          high: updatedHigh,
          low: updatedLow,
          close: livePrice,
        });
      } else {
        series.update({
          time: last.time,
          value: livePrice,
        });
      }
      setHud((prev) =>
        prev
          ? {
              ...prev,
              high: updatedHigh,
              low: updatedLow,
              close: livePrice,
              isUp: livePrice >= last.open,
            }
          : prev
      );
    } catch {
      // Ignorar si la serie ya fue desmontada
    }
  }, [livePrice, chartMode, normalizedCandles]);

  const activeMaBadges = useMemo(() => {
    if (!hud) return [];
    const items: { key: keyof typeof MA_META; val: number }[] = [];
    if (indicators.sma50 && hud.sma50 != null) items.push({ key: "sma50", val: hud.sma50 });
    if (indicators.sma200 && hud.sma200 != null) items.push({ key: "sma200", val: hud.sma200 });
    if (indicators.ema150 && hud.ema150 != null) items.push({ key: "ema150", val: hud.ema150 });
    if (indicators.ema200 && hud.ema200 != null) items.push({ key: "ema200", val: hud.ema200 });
    return items;
  }, [hud, indicators]);

  const isUpCandle = hud ? hud.close >= hud.open : true;

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-white/[0.06] bg-[#070a10] ${
        isExpanded ? "h-full" : "h-[240px] sm:h-[260px]"
      }`}
    >
      {/* Contenedor Canvas de TradingView lightweight-charts */}
      <div
        ref={hostRef}
        className="w-full h-full touch-none"
        aria-label="Gráfico interactivo de precios"
      />

      {/* Leyenda viva OHLC + MAs (estilo TradingView, no bloquea gestos) */}
      {hud && (
        <div className="pointer-events-none absolute top-2 left-2.5 right-[76px] z-10 flex flex-col gap-0.5 text-[10px] sm:text-[11px] font-mono tabular-nums leading-tight">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-zinc-400">
            <span>
              A <span className="text-zinc-200">{formatHudPrice(hud.open, currency)}</span>
            </span>
            <span>
              M <span className="text-emerald-400">{formatHudPrice(hud.high, currency)}</span>
            </span>
            <span>
              m <span className="text-rose-400">{formatHudPrice(hud.low, currency)}</span>
            </span>
            <span>
              C{" "}
              <span className={isUpCandle ? "text-emerald-400 font-semibold" : "text-rose-400 font-semibold"}>
                {formatHudPrice(hud.close, currency)}
              </span>
            </span>
            {indicators.volume && hud.volume != null && hud.volume > 0 && (
              <span className="hidden sm:inline text-zinc-500">
                Vol <span className="text-zinc-300">{formatCompactVol(hud.volume)}</span>
              </span>
            )}
          </div>

          {isExpanded && activeMaBadges.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px]">
              {activeMaBadges.map(({ key, val }) => {
                const meta = MA_META[key];
                return (
                  <span key={key} className="inline-flex items-center gap-1 text-zinc-300">
                    <span
                      className="inline-block w-2.5 h-[2px] rounded-full"
                      style={{
                        backgroundColor: meta.dashed ? "transparent" : meta.color,
                        borderTop: meta.dashed ? `2px dashed ${meta.color}` : undefined,
                      }}
                    />
                    <span className="text-zinc-400">{meta.short}</span>
                    <span style={{ color: meta.color }}>{formatHudPrice(val, currency)}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Botón expandir (solo en vista compacta) */}
      {!isExpanded && onToggleExpand && (
        <button
          type="button"
          onClick={onToggleExpand}
          aria-label="Expandir gráfico a pantalla completa"
          title="Ver gráfico en pantalla completa"
          className="absolute top-2 right-2 z-20 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0e131f]/85 hover:bg-[#172033] border border-white/[0.1] text-[10px] font-sans font-medium text-zinc-200 hover:text-white backdrop-blur-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
        >
          <Maximize2 className="w-3 h-3 text-sky-400" aria-hidden="true" />
          <span className="hidden sm:inline">Expandir</span>
        </button>
      )}
    </div>
  );
}
