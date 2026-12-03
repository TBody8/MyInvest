"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { ArrowLeftRight, Percent } from "lucide-react";
import type { ComparableMetricKey } from "./MetricCompareModal";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDecimalEs, formatPercentEs } from "@/lib/fundamentalFormat";
import type {
  FundamentalHistoryPoint,
  HistoricalMedians,
} from "@/types/fundamentals";
import MarginOverview from "./MarginOverview";

type MarginMetric =
  | "grossMargin"
  | "ebitdaMargin"
  | "operatingMargin"
  | "netMargin"
  | "fcfMargin"
  | "roe"
  | "roic";

type ViewMode = "overview" | "detail";

interface MarginsChartProps {
  history: FundamentalHistoryPoint[];
  medians: HistoricalMedians;
  onCompare?: (metricKey: ComparableMetricKey, label: string, unit: "currency" | "percent" | "multiple") => void;
}

const METRICS: { id: MarginMetric; label: string; desc: string }[] = [
  { id: "grossMargin", label: "Margen bruto", desc: "Beneficio bruto / ingresos" },
  { id: "ebitdaMargin", label: "Margen EBITDA", desc: "EBITDA / ingresos" },
  { id: "operatingMargin", label: "Margen operativo", desc: "EBIT / ingresos" },
  { id: "netMargin", label: "Margen neto", desc: "Beneficio neto / ingresos" },
  { id: "fcfMargin", label: "Margen FCF", desc: "Flujo libre / ingresos" },
  { id: "roe", label: "ROE", desc: "Retorno sobre patrimonio neto" },
  { id: "roic", label: "ROIC", desc: "Retorno sobre capital invertido" },
];

const HIGHLIGHT_METRICS: { id: MarginMetric; label: string }[] = [
  { id: "fcfMargin", label: "Margen FCF" },
  { id: "roe", label: "ROE" },
  { id: "roic", label: "ROIC" },
];

export default function MarginsChart({ history, medians, onCompare }: MarginsChartProps) {
  const [mode, setMode] = useState<ViewMode>("overview");
  const [selectedMetric, setSelectedMetric] =
    useState<MarginMetric>("operatingMargin");
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null);
  const gradientId = useId();

  useEffect(() => {
    setActivePointIndex(null);
  }, [history, selectedMetric]);

  const latest = history.at(-1) ?? null;

  const series = useMemo(() => {
    return history
      .map((item) => ({
        period: item.period,
        date: item.date,
        value: item[selectedMetric] as number | null | undefined,
      }))
      .filter(
        (item): item is { period: string; date: string; value: number } =>
          item.value != null && Number.isFinite(item.value),
      );
  }, [history, selectedMetric]);

  const medianVal = medians[selectedMetric] ?? null;

  const effectiveActiveIndex =
    activePointIndex !== null && activePointIndex < series.length
      ? activePointIndex
      : series.length > 0
        ? series.length - 1
        : null;

  const activePoint =
    effectiveActiveIndex !== null ? series[effectiveActiveIndex] : null;

  const diffFromMedian =
    activePoint != null && medianVal != null
      ? activePoint.value - medianVal
      : null;

  const hasNegative = useMemo(
    () =>
      series.some((p) => p.value < 0) ||
      (medianVal != null && medianVal < 0),
    [series, medianVal],
  );

  const selectedMeta =
    METRICS.find((m) => m.id === selectedMetric) ?? METRICS[0];

  const openMetricDetail = (metric: MarginMetric) => {
    setSelectedMetric(metric);
    setActivePointIndex(null);
    setMode("detail");
  };

  return (
    <section
      aria-label="Rentabilidad, márgenes y retorno sobre capital"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      {/* Cabecera con conmutador de vista */}
      <div className="space-y-3 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Percent className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">
              Rentabilidad y márgenes
            </h2>
          </div>

          {onCompare && (
            <button
              type="button"
              onClick={() => onCompare(selectedMetric, selectedMeta.label, "percent")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08] hover:text-white transition-colors shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Comparar</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Vista de rentabilidad"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "overview"}
            onClick={() => setMode("overview")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
              mode === "overview"
                ? "bg-white/[0.08] text-white border border-white/[0.12]"
                : "text-zinc-400 hover:text-zinc-200 border border-transparent hover:bg-white/[0.04]"
            }`}
          >
            Comparativa de márgenes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "detail"}
            onClick={() => setMode("detail")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
              mode === "detail"
                ? "bg-white/[0.08] text-white border border-white/[0.12]"
                : "text-zinc-400 hover:text-zinc-200 border border-transparent hover:bg-white/[0.04]"
            }`}
          >
            Detalle vs. mediana
          </button>
        </div>
      </div>

      {mode === "overview" ? (
        <div className="space-y-4">
          <MarginOverview history={history} embedded />

          {/* Acceso directo en primer plano a Margen FCF, ROE y ROIC */}
          <div className="pt-3 border-t border-white/[0.06] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-zinc-300">
                Retorno sobre capital y caja ({latest?.period || "Reciente"})
              </span>
              <span className="text-[11px] text-zinc-400 hidden sm:inline">
                Pulsa para ver evolución vs. mediana
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-white/[0.06] border-y border-white/[0.06]">
              {HIGHLIGHT_METRICS.map((item) => {
                const val = latest?.[item.id] ?? null;
                const med = medians[item.id] ?? null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => openMetricDetail(item.id)}
                    className="py-2.5 px-2 sm:px-3 first:pl-0 last:pr-0 text-left hover:bg-white/[0.03] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/60"
                  >
                    <span className="block text-[11px] text-zinc-400">
                      {item.label}
                    </span>
                    <span className="mt-0.5 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
                      {formatPercentEs(val, 1)}
                    </span>
                    <span className="block text-[11px] text-zinc-400 font-mono tabular-nums">
                      Med. {formatPercentEs(med, 1)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Selector de las 7 métricas */}
          <div className="relative">
            <div
              role="tablist"
              aria-label="Métrica de margen o rentabilidad"
              className="flex items-center gap-1 overflow-x-auto no-scrollbar pr-6 sm:pr-0"
            >
              {METRICS.map((m) => {
                const selected = selectedMetric === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => {
                      setSelectedMetric(m.id);
                      setActivePointIndex(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                      selected
                        ? "bg-emerald-500/15 text-emerald-200 border border-emerald-400/30"
                        : "text-zinc-400 hover:text-zinc-200 border border-transparent hover:bg-white/[0.04]"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#0e131f] to-transparent sm:hidden"
            />
          </div>

          {/* HUD de diagnóstico del punto activo vs mediana */}
          <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-y border-white/[0.06]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-white font-mono tabular-nums">
                {activePoint ? activePoint.period : "Sin datos"}
              </span>
              <span className="text-xs text-zinc-400 truncate">
                {selectedMeta.label} · {selectedMeta.desc}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums shrink-0">
              <span className="text-sm font-semibold text-white">
                {formatPercentEs(activePoint?.value, 1)}
              </span>

              {medianVal != null && (
                <span className="text-xs text-zinc-400">
                  Mediana:{" "}
                  <span className="text-zinc-200 font-medium">
                    {formatPercentEs(medianVal, 1)}
                  </span>
                </span>
              )}

              {diffFromMedian != null && (
                <span
                  className={`text-xs font-medium ${
                    diffFromMedian >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {diffFromMedian >= 0 ? "+" : ""}
                  {formatDecimalEs(diffFromMedian, 1)} pp vs. med.
                </span>
              )}
            </div>
          </div>

          {/* Gráfico Recharts AreaChart vs mediana */}
          {series.length === 0 ? (
            <div className="h-[230px] flex items-center justify-center text-xs text-zinc-400">
              No hay histórico disponible para esta métrica.
            </div>
          ) : (
            <div className="w-full min-h-[230px] min-w-0">
              <ResponsiveContainer width="100%" height={230} minWidth={0}>
                <AreaChart
                  data={series}
                  margin={{ top: 14, right: 12, left: 0, bottom: 4 }}
                  onClick={(state) => {
                    if (
                      state &&
                      typeof state.activeTooltipIndex === "number" &&
                      state.activeTooltipIndex >= 0
                    ) {
                      setActivePointIndex(state.activeTooltipIndex);
                    }
                  }}
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34d399" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#34d399" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: "#a1a1aa" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={14}
                  />
                  <YAxis
                    width={48}
                    tick={{ fontSize: 11, fill: "#a1a1aa" }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  {hasNegative && (
                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.22)" />
                  )}
                  {medianVal != null && (
                    <ReferenceLine
                      y={medianVal}
                      stroke="#fbbf24"
                      strokeDasharray="4 3"
                      strokeWidth={1.5}
                      label={{
                        value: `Med. ${formatPercentEs(medianVal, 1)}`,
                        position: "insideTopLeft",
                        fill: "#fbbf24",
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as {
                        period: string;
                        value: number;
                      };
                      const diff =
                        medianVal != null ? pt.value - medianVal : null;
                      return (
                        <div className="rounded-lg border border-white/[0.1] bg-[#080b11]/95 px-3 py-2 shadow-xl text-xs space-y-1">
                          <div className="flex items-center justify-between gap-4">
                            <span className="font-semibold text-white font-mono tabular-nums">
                              {pt.period}
                            </span>
                            <span className="text-zinc-400">
                              {selectedMeta.label}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
                            <span className="font-semibold text-white">
                              {formatPercentEs(pt.value, 1)}
                            </span>
                            {diff != null && (
                              <span
                                className={
                                  diff >= 0 ? "text-emerald-400" : "text-rose-400"
                                }
                              >
                                {diff >= 0 ? "+" : ""}
                                {formatDecimalEs(diff, 1)} pp
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="#34d399"
                    strokeWidth={2}
                    fill={`url(#${gradientId})`}
                    isAnimationActive={false}
                    dot={{ r: 3.5, fill: "#0e131f", stroke: "#34d399", strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: "#34d399", stroke: "#f8fafc", strokeWidth: 1.5 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Leyenda */}
          <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-emerald-400 inline-block" aria-hidden="true" />
                <span>Evolución publicada</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-0 border-t-2 border-dashed border-amber-400 inline-block"
                  aria-hidden="true"
                />
                <span>Mediana histórica</span>
              </span>
            </div>
            <span className="hidden sm:inline">
              Haz clic en un punto para comparar con la mediana
            </span>
          </div>
        </div>
      )}

      {/* Nota metodológica ROE/ROIC */}
      <p className="text-[11px] text-zinc-400 leading-relaxed pt-2 border-t border-white/[0.06]">
        ROE y ROIC usan saldos medios de apertura y cierre cuando existen (si falta apertura, saldo de cierre). En vista trimestral se anualiza el flujo ×4; no equivale a rentabilidad anual observada. El ROE puede elevarse por apalancamiento o menor patrimonio. Histórico disponible:{" "}
        <span className="font-mono tabular-nums text-zinc-300">
          {history.length}
        </span>{" "}
        períodos.
      </p>
    </section>
  );
}
