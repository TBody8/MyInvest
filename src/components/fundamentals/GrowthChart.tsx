"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, BarChart3, Users } from "lucide-react";
import type { ComparableMetricKey } from "./MetricCompareModal";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactCurrencyEs,
  formatPercentEs,
  formatPriceEs,
} from "@/lib/fundamentalFormat";
import type {
  FundamentalForecastPoint,
  FundamentalHistoryPoint,
} from "@/types/fundamentals";

type GrowthMetric = "revenue" | "grossProfit" | "ebitda" | "netIncome" | "eps";

interface GrowthChartProps {
  history: FundamentalHistoryPoint[];
  forecasts: FundamentalForecastPoint[];
  currency: string;
  onCompare?: (metricKey: ComparableMetricKey, label: string, unit: "currency" | "percent" | "multiple") => void;
}

interface SeriesPoint {
  period: string;
  value: number;
  yoy: number | null;
  isForecast: boolean;
  label: string;
  analysts: number | null;
}

const METRICS: { id: GrowthMetric; label: string }[] = [
  { id: "revenue", label: "Ingresos" },
  { id: "grossProfit", label: "Beneficio bruto" },
  { id: "ebitda", label: "EBITDA" },
  { id: "netIncome", label: "Beneficio neto" },
  { id: "eps", label: "BPA diluido" },
];

export default function GrowthChart({
  history,
  forecasts,
  currency,
  onCompare,
}: GrowthChartProps) {
  const [selectedMetric, setSelectedMetric] = useState<GrowthMetric>("revenue");
  const [activeItemIndex, setActiveItemIndex] = useState<number | null>(null);

  useEffect(() => {
    setActiveItemIndex(null);
  }, [history, selectedMetric]);

  const isEps = selectedMetric === "eps";

  const combinedSeries = useMemo<SeriesPoint[]>(() => {
    const pastItems: SeriesPoint[] = [];

    for (const item of history) {
      const rawVal = item[selectedMetric];
      if (rawVal == null || !Number.isFinite(rawVal)) continue;

      const yoy =
        selectedMetric === "revenue"
          ? item.revenueYoY ?? null
          : selectedMetric === "netIncome"
            ? item.netIncomeYoY ?? null
            : selectedMetric === "eps"
              ? item.epsYoY ?? null
              : null;

      pastItems.push({
        period: item.period,
        value: rawVal,
        yoy,
        isForecast: false,
        label: "Dato publicado",
        analysts: null,
      });
    }

    const futureItems: SeriesPoint[] = [];

    for (const fc of forecasts) {
      let val: number | null | undefined = null;
      let yoy: number | null | undefined = null;

      if (selectedMetric === "revenue") {
        val = fc.revenue;
        yoy = fc.revenueYoY;
      } else if (selectedMetric === "eps") {
        val = fc.eps;
        yoy = fc.epsYoY;
      } else if (selectedMetric === "netIncome") {
        val = fc.netIncome;
        yoy = null;
      } else if (selectedMetric === "ebitda" || selectedMetric === "grossProfit") {
        val = null;
      }

      if (val == null || !Number.isFinite(val)) continue;

      futureItems.push({
        period: fc.period,
        value: val,
        yoy: yoy ?? null,
        isForecast: true,
        label: fc.label || "Consenso de analistas",
        analysts: fc.numberOfAnalysts ?? null,
      });
    }

    return [...pastItems, ...futureItems];
  }, [history, forecasts, selectedMetric]);

  const hasForecast = useMemo(
    () => combinedSeries.some((item) => item.isForecast),
    [combinedSeries],
  );

  const effectiveActiveIndex =
    activeItemIndex !== null && activeItemIndex < combinedSeries.length
      ? activeItemIndex
      : combinedSeries.length > 0
        ? combinedSeries.length - 1
        : null;

  const activeItem =
    effectiveActiveIndex !== null ? combinedSeries[effectiveActiveIndex] : null;

  const formatMetricValue = (val: number | null | undefined) =>
    isEps
      ? formatPriceEs(val, currency, 2)
      : formatCompactCurrencyEs(val, currency, 2);

  const formatAxisTick = (val: number) =>
    isEps
      ? formatPriceEs(val, currency, 1)
      : formatCompactCurrencyEs(val, currency, 1);

  return (
    <section
      aria-label="Crecimiento y previsión futura"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      {/* Cabecera y selector de métrica */}
      <div className="space-y-3 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BarChart3 className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">
              Crecimiento y previsión futura
            </h2>
            {history.length > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                ({history.length} per.)
              </span>
            )}
          </div>

          {onCompare && (selectedMetric === "revenue" || selectedMetric === "netIncome") && (
            <button
              type="button"
              onClick={() =>
                onCompare(
                  selectedMetric,
                  selectedMetric === "revenue" ? "Ingresos" : "Beneficio neto",
                  "currency"
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:bg-white/[0.08] hover:text-white transition-colors shrink-0"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>Comparar</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Métrica de crecimiento"
          className="flex flex-wrap items-center gap-1.5"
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
                  setActiveItemIndex(null);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                  selected
                    ? "bg-sky-500/15 text-sky-200 border border-sky-400/30"
                    : "text-zinc-400 hover:text-zinc-200 border border-transparent hover:bg-white/[0.04]"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {!hasForecast && combinedSeries.length > 0 && (
        <p className="text-xs text-zinc-400 leading-relaxed">
          Sin previsiones de consenso para esta métrica y período. Se muestran únicamente resultados publicados.
        </p>
      )}

      {/* HUD superior interactivo */}
      {activeItem && (
        <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-y border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-white font-mono tabular-nums">
              {activeItem.period}
            </span>
            <span className="text-xs text-zinc-400 truncate">
              {activeItem.label}
            </span>
            {activeItem.isForecast && activeItem.analysts != null && activeItem.analysts > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-white/[0.05] text-zinc-300 border border-white/[0.08] shrink-0">
                <Users className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                <span className="font-mono tabular-nums">{activeItem.analysts}</span>
                <span>analistas</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 font-mono tabular-nums shrink-0">
            <span className="text-sm font-semibold text-white">
              {formatMetricValue(activeItem.value)}
            </span>
            {activeItem.yoy != null && (
              <span
                className={`text-xs font-medium ${
                  activeItem.yoy >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {formatPercentEs(activeItem.yoy, 1, true)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Gráfico Recharts responsive */}
      {combinedSeries.length === 0 ? (
        <div className="h-[240px] flex items-center justify-center text-xs text-zinc-400">
          No hay datos publicados suficientes para esta métrica.
        </div>
      ) : (
        <div className="w-full min-h-[240px] min-w-0">
          <ResponsiveContainer width="100%" height={240} minWidth={0}>
            <BarChart
              data={combinedSeries}
              margin={{ top: 12, right: 8, left: 0, bottom: 4 }}
              barCategoryGap="22%"
              onClick={(state) => {
                if (
                  state &&
                  typeof state.activeTooltipIndex === "number" &&
                  state.activeTooltipIndex >= 0
                ) {
                  setActiveItemIndex(state.activeTooltipIndex);
                }
              }}
            >
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 11, fill: "#a1a1aa" }}
                axisLine={false}
                tickLine={false}
                minTickGap={12}
              />
              <YAxis
                width={70}
                tick={{ fontSize: 11, fill: "#a1a1aa" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => formatAxisTick(Number(v))}
              />
              <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
              <Tooltip
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const point = payload[0].payload as SeriesPoint;
                  return (
                    <div className="rounded-lg border border-white/[0.1] bg-[#080b11]/95 px-3 py-2 shadow-xl text-xs space-y-1">
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-semibold text-white font-mono tabular-nums">
                          {point.period}
                        </span>
                        <span className="text-[11px] text-zinc-400">
                          {point.isForecast ? "Consenso" : "Publicado"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 font-mono tabular-nums">
                        <span className="text-zinc-300 font-semibold">
                          {formatMetricValue(point.value)}
                        </span>
                        {point.yoy != null && (
                          <span
                            className={
                              point.yoy >= 0 ? "text-emerald-400" : "text-rose-400"
                            }
                          >
                            {formatPercentEs(point.yoy, 1, true)} YoY
                          </span>
                        )}
                      </div>
                      {point.isForecast && point.analysts != null && point.analysts > 0 && (
                        <p className="text-[11px] text-zinc-400">
                          Basado en{" "}
                          <span className="font-mono tabular-nums text-zinc-300">
                            {point.analysts}
                          </span>{" "}
                          analistas
                        </p>
                      )}
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="value"
                isAnimationActive={false}
                maxBarSize={40}
                radius={[3, 3, 0, 0]}
                className="cursor-pointer"
                onClick={(_, index) => {
                  if (typeof index === "number") setActiveItemIndex(index);
                }}
              >
                {combinedSeries.map((entry, idx) => {
                  const isSelected = effectiveActiveIndex === idx;
                  const fill =
                    entry.value < 0
                      ? "#f43f5e"
                      : entry.isForecast
                        ? "#64748b"
                        : "#38bdf8";
                  const stroke = isSelected
                    ? "#f8fafc"
                    : entry.isForecast
                      ? "#94a3b8"
                      : "transparent";
                  return (
                    <Cell
                      key={`${entry.period}-${idx}`}
                      fill={fill}
                      fillOpacity={
                        activeItemIndex === null || isSelected ? 0.92 : 0.65
                      }
                      stroke={stroke}
                      strokeWidth={isSelected ? 1.5 : entry.isForecast ? 1 : 0}
                      strokeDasharray={entry.isForecast && !isSelected ? "3 2" : undefined}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Leyenda sobria */}
      <div className="pt-2.5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-400 inline-block" aria-hidden="true" />
            <span>Histórico publicado</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm bg-slate-500 border border-slate-400 border-dashed inline-block"
              aria-hidden="true"
            />
            <span>{hasForecast ? "Consenso de analistas" : "Sin consenso disponible"}</span>
          </span>
          {combinedSeries.some((item) => item.value < 0) && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" aria-hidden="true" />
              <span>Valor negativo</span>
            </span>
          )}
        </div>
        <span className="text-zinc-400 hidden sm:inline">
          Haz clic en una barra para fijar el período
        </span>
      </div>
    </section>
  );
}
