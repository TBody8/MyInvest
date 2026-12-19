"use client";

import ModalPortal from "@/components/ui/ModalPortal";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  BaselineSeries,
  ColorType,
  CrosshairMode,
  LineSeries,
  LineStyle,
  TrackingModeExitMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  type SeriesType,
  type Time,
  type UTCTimestamp,
} from "lightweight-charts";
import { Minimize2, RotateCcw } from "lucide-react";
import type { BrokerFilter, ChartPoint, ChartView, Timeframe } from "@/types/trading212";
import { formatEur, formatPct } from "@/lib/utils";
import { EVENT_COLORS } from "@/lib/chartEvents";

interface PortfolioExpandedChartModalProps {
  data?: Record<Timeframe, ChartPoint[]>;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  currentView: ChartView;
  onViewChange: (view: ChartView) => void;
  currentBroker: BrokerFilter;
  onClose: () => void;
}

const TIMEFRAMES: Array<{ id: Timeframe; label: string }> = [
  { id: "D", label: "1D" },
  { id: "W", label: "1S" },
  { id: "M", label: "1M" },
  { id: "6M", label: "6M" },
  { id: "Y", label: "1A" },
  { id: "ALL", label: "TODO" },
];

const VIEWS: Array<{ id: ChartView; label: string }> = [
  { id: "profit", label: "Beneficio" },
  { id: "value", label: "Valor" },
  { id: "returnPct", label: "%" },
];

interface NormalizedPoint {
  sec: number;
  point: ChartPoint;
}

function normalizePoints(rawPoints: ChartPoint[]): NormalizedPoint[] {
  if (!rawPoints || rawPoints.length === 0) return [];

  // Filtrar puntos inactivos iniciales si existen puntos activos
  const hasActive = rawPoints.some(
    (p) => (p.totalInvested ?? 0) > 0 || (p.totalValue ?? 0) > 0,
  );
  const filtered = hasActive
    ? rawPoints.filter((p) => (p.totalInvested ?? 0) > 0 || (p.totalValue ?? 0) > 0)
    : rawPoints;

  const bySec = new Map<number, ChartPoint>();
  const baseFallbackSec = Math.floor(Date.now() / 1000) - filtered.length * 86400;

  filtered.forEach((p, idx) => {
    const rawTs = typeof p.timestamp === "number" && Number.isFinite(p.timestamp)
      ? Math.floor(p.timestamp / 1000)
      : baseFallbackSec + idx * 86400;
    bySec.set(rawTs, p);
  });

  return Array.from(bySec.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([sec, point]) => ({ sec, point }));
}

function getMetricValue(point: ChartPoint, view: ChartView): number {
  if (view === "value") return point.totalValue;
  if (view === "returnPct") return point.realProfitPct;
  return point.realProfit;
}

export default function PortfolioExpandedChartModal({
  data,
  timeframe,
  onTimeframeChange,
  currentView,
  onViewChange,
  currentBroker,
  onClose,
}: PortfolioExpandedChartModalProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const lastHudSecRef = useRef<number | null>(null);
  const lastWidthRef = useRef<number>(0);
  const [showCostLine, setShowCostLine] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);
  const [activePoint, setActivePoint] = useState<ChartPoint | null>(null);

  const normalized = useMemo(() => {
    const raw = data?.[timeframe] || [];
    return normalizePoints(raw);
  }, [data, timeframe]);

  const latestPoint = normalized.length > 0 ? normalized[normalized.length - 1].point : null;

  useEffect(() => {
    setActivePoint(latestPoint);
  }, [latestPoint]);

  // Bloquear scroll del body y cerrar con Escape
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container || normalized.length === 0) return;

    const isIntraday = timeframe === "D" || timeframe === "W";

    const chart = createChart(container, {
      width: container.clientWidth || 360,
      height: container.clientHeight || 480,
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
        scaleMargins: { top: 0.2, bottom: 0.12 },
      },
      timeScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        timeVisible: isIntraday,
        secondsVisible: false,
        rightOffset: normalized.length < 25 ? 2 : 5,
        minBarSpacing: 1.5,
        maxBarSpacing: Math.max(80, Math.ceil((container.clientWidth || 1200) / Math.max(4, normalized.length - 1))),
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
        priceFormatter: (p: number) =>
          currentView === "returnPct" ? formatPct(p, true) : formatEur(p, currentView === "profit"),
      },
    });

    chartRef.current = chart;

    // 1. Serie principal: BaselineSeries (Beneficio / %) o AreaSeries (Valor Cartera)
    let mainSeries: ISeriesApi<SeriesType>;
    if (currentView === "value") {
      const area = chart.addSeries(AreaSeries, {
        lineColor: "#fbbf24",
        topColor: "rgba(251, 191, 36, 0.22)",
        bottomColor: "rgba(251, 191, 36, 0.0)",
        lineWidth: 2,
      });
      area.setData(
        normalized.map(({ sec, point }) => ({
          time: sec as UTCTimestamp,
          value: point.totalValue,
        })),
      );
      mainSeries = area;

      // Línea punteada de coste invertido
      if (showCostLine) {
        const costSeries = chart.addSeries(LineSeries, {
          color: "rgba(148, 163, 184, 0.75)",
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          crosshairMarkerVisible: false,
          lastValueVisible: false,
          priceLineVisible: false,
        });
        costSeries.setData(
          normalized.map(({ sec, point }) => ({
            time: sec as UTCTimestamp,
            value: point.totalInvested,
          })),
        );
      }
    } else {
      const baseline = chart.addSeries(BaselineSeries, {
        baseValue: { type: "price", price: 0 },
        topLineColor: "#38bdf8",
        topFillColor1: "rgba(56, 189, 248, 0.24)",
        topFillColor2: "rgba(56, 189, 248, 0.02)",
        bottomLineColor: "#f43f5e",
        bottomFillColor1: "rgba(244, 63, 94, 0.02)",
        bottomFillColor2: "rgba(244, 63, 94, 0.24)",
        lineWidth: 2,
      });
      baseline.setData(
        normalized.map(({ sec, point }) => ({
          time: sec as UTCTimestamp,
          value: getMetricValue(point, currentView),
        })),
      );
      mainSeries = baseline;
    }

    // 2. Marcadores de eventos (anclados exactamente sobre la curva con atPriceMiddle)
    if (showEvents) {
      const markers: SeriesMarker<Time>[] = [];
      for (const { sec, point } of normalized) {
        const events = point.tradeEvents || (point.tradeEvent ? [point.tradeEvent] : []);
        if (events.length === 0) continue;
        const primary = events[0];
        const color =
          primary.type === "DEPOSIT"
            ? "#60a5fa"
            : EVENT_COLORS[primary.type] || "#38bdf8";
        markers.push({
          time: sec as UTCTimestamp,
          position: "atPriceMiddle",
          price: getMetricValue(point, currentView),
          color,
          shape: "circle",
          size: 0.7,
        });
      }
      if (markers.length > 0) {
        createSeriesMarkers(mainSeries, markers, { zOrder: "aboveSeries" });
      }
    }

    chart.timeScale().fitContent();
    lastWidthRef.current = container.clientWidth || 0;
    lastHudSecRef.current = null;

    // 3. Crosshair -> actualizar HUD superior solo cuando cambia el punto (evita micro-tirones a 120Hz)
    const pointBySec = new Map<number, ChartPoint>();
    for (const { sec, point } of normalized) {
      pointBySec.set(sec, point);
    }

    chart.subscribeCrosshairMove((param) => {
      const sec = typeof param.time === "number" ? param.time : null;
      if (sec === lastHudSecRef.current) return;
      lastHudSecRef.current = sec;
      if (sec === null) {
        setActivePoint(latestPoint);
        return;
      }
      const found = pointBySec.get(sec);
      setActivePoint(found || latestPoint);
    });

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      const w = Math.floor(width);
      const h = Math.floor(height);
      if (w > 0 && h > 0) {
        const widthChangedSignificantly = Math.abs(w - lastWidthRef.current) > 24;
        lastWidthRef.current = w;
        chart.applyOptions({
          width: w,
          height: h,
          timeScale: {
            maxBarSpacing: Math.max(80, Math.ceil(w / Math.max(4, normalized.length - 1))),
          },
        });
        if (widthChangedSignificantly) {
          chart.timeScale().fitContent();
        }
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [normalized, timeframe, currentView, showCostLine, showEvents, latestPoint]);

  useEffect(() => {
    if (resetSignal === 0 || !chartRef.current) return;
    chartRef.current.timeScale().fitContent();
    chartRef.current.priceScale("right").applyOptions({ autoScale: true });
  }, [resetSignal]);

  const brokerLabel =
    currentBroker === "t212" ? "Trading 212" : currentBroker === "revolut" ? "Revolut" : "Cartera Total";

  const hudEvents = activePoint
    ? activePoint.tradeEvents || (activePoint.tradeEvent ? [activePoint.tradeEvent] : [])
    : [];

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Gráfico expandido de cartera"
        className="fixed inset-0 z-[120] flex flex-col bg-[#070a10] pt-[max(8px,env(safe-area-inset-top))] pb-[max(8px,env(safe-area-inset-bottom))] px-2 sm:p-3.5 sm:pt-[max(14px,env(safe-area-inset-top))] landscape:p-1.5 font-mono text-zinc-100 select-none overflow-hidden h-[100dvh] max-h-[100dvh]"
        onClick={(e) => e.stopPropagation()}
      >
      {/* Cabecera compacta en 2 filas (limpia en 390px móvil) */}
      <div className="flex flex-col gap-1.5 pb-2 landscape:pb-1 border-b border-white/[0.06] shrink-0">
        {/* Fila 1: Título + valor actual + cerrar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-sm sm:text-base font-sans font-semibold text-white tracking-tight shrink-0">
              {brokerLabel}
            </span>
            {latestPoint && (
              <span
                className={`text-xs sm:text-sm font-bold tabular-nums truncate ${
                  currentView === "value"
                    ? "text-amber-300"
                    : latestPoint.realProfit >= 0
                      ? "text-sky-300"
                      : "text-rose-400"
                }`}
              >
                {currentView === "value"
                  ? formatEur(latestPoint.totalValue)
                  : currentView === "returnPct"
                    ? formatPct(latestPoint.realProfitPct, true)
                    : formatEur(latestPoint.realProfit, true)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar gráfico expandido"
            title="Volver al panel principal"
            className="w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300 hover:text-white transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Fila 2: Vista + Período + Opciones mínimas */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            {/* Selector de vista */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[11px]">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onViewChange(v.id)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    currentView === v.id
                      ? "bg-white/[0.14] text-white font-bold"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {/* Selector de período */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[11px]">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => onTimeframeChange(tf.id)}
                  className={`px-1.5 sm:px-2 py-0.5 rounded transition-colors ${
                    timeframe === tf.id
                      ? "bg-white/[0.14] text-white font-bold"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {currentView === "value" && (
              <button
                type="button"
                onClick={() => setShowCostLine((v) => !v)}
                aria-pressed={showCostLine}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                  showCostLine
                    ? "bg-white/[0.08] border-white/[0.16] text-zinc-100"
                    : "bg-transparent border-white/[0.06] text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <span className="inline-block w-2.5 h-[2px] border-t-2 border-dashed border-zinc-400" />
                <span>Coste</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowEvents((v) => !v)}
              aria-pressed={showEvents}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] transition-colors ${
                showEvents
                  ? "bg-white/[0.08] border-white/[0.16] text-zinc-100"
                  : "bg-transparent border-white/[0.06] text-zinc-500 hover:text-zinc-300"
              }`}
            >
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-sky-400" />
              <span className="hidden sm:inline">Eventos</span>
            </button>

            <button
              type="button"
              onClick={() => setResetSignal((n) => n + 1)}
              aria-label="Ajustar zoom del gráfico de cartera"
              title="Ajustar vista completa"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-[11px] text-zinc-300 hover:text-white transition-colors"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Ajustar</span>
            </button>
          </div>
        </div>
      </div>

      {/* Área de gráfico */}
      <div className="relative flex-1 mt-1.5 min-h-0 h-full overflow-hidden rounded-xl border border-white/[0.06] bg-[#070a10]">
        {normalized.length < 2 ? (
          <div className="h-full flex items-center justify-center text-xs text-zinc-500 px-4 text-center">
            No hay suficientes observaciones en este período para trazar la curva.
          </div>
        ) : (
          <div
            ref={hostRef}
            className="w-full h-full touch-none"
            aria-label="Gráfico interactivo de evolución de cartera"
          />
        )}

        {/* Leyenda viva arriba a la izquierda (no bloquea gestos) */}
        {activePoint && (
          <div className="pointer-events-none absolute top-2 left-2.5 right-[76px] z-10 flex flex-col gap-0.5 text-[10px] sm:text-[11px] font-mono tabular-nums leading-tight">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-zinc-400">
              <span className="text-zinc-300">{activePoint.fullDate}</span>
              <span>
                Val <span className="text-zinc-100">{formatEur(activePoint.totalValue)}</span>
              </span>
              <span>
                Benef{" "}
                <span className={activePoint.realProfit >= 0 ? "text-sky-300 font-semibold" : "text-rose-400 font-semibold"}>
                  {formatEur(activePoint.realProfit, true)} ({formatPct(activePoint.realProfitPct, true)})
                </span>
              </span>
              <span className="hidden sm:inline text-zinc-500">
                Coste <span className="text-zinc-300">{formatEur(activePoint.totalInvested)}</span>
              </span>
            </div>

            {hudEvents.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {hudEvents.slice(0, 2).map((ev, i) => (
                  <span
                    key={i}
                    style={{
                      borderColor: EVENT_COLORS[ev.type],
                      color: ev.type === "DEPOSIT" ? "#93b4ff" : EVENT_COLORS[ev.type],
                    }}
                    className="px-1.5 py-0.5 rounded border bg-[#0e131f]/90 text-[10px] font-semibold"
                  >
                    {ev.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      </div>
    </ModalPortal>
  );
}
