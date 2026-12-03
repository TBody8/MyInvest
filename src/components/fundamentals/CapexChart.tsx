"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactCurrencyEs,
  formatPercentEs,
} from "@/lib/fundamentalFormat";
import type { FundamentalHistoryPoint } from "@/types/fundamentals";

type CapexView = "amount" | "intensity" | "quality";

interface CapexChartProps {
  history: FundamentalHistoryPoint[];
  currency: string;
}

const VIEW_MODES: { id: CapexView; label: string }[] = [
  { id: "amount", label: "Caja y CapEx" },
  { id: "intensity", label: "CapEx / ingresos" },
  { id: "quality", label: "Beneficio vs. caja" },
];

const SERIES_LABELS: Record<string, string> = {
  capex: "CapEx (desembolso)",
  ocf: "Flujo operativo",
  fcf: "Flujo libre",
  profit: "Beneficio neto",
  intensity: "CapEx / ingresos",
};

const TABLE_HEADERS: Record<string, string> = {
  capex: "CapEx",
  ocf: "Flujo operativo",
  fcf: "Flujo libre",
  profit: "Beneficio neto",
  intensity: "CapEx / ingresos",
};

export default function CapexChart({ history, currency }: CapexChartProps) {
  const [view, setView] = useState<CapexView>("amount");

  const data = useMemo(
    () =>
      history.map((p) => ({
        period: p.period,
        capex: p.capex ?? null,
        ocf: p.operatingCashFlow ?? null,
        fcf: p.freeCashFlow ?? null,
        profit: p.netIncome ?? null,
        intensity:
          p.capex != null && p.revenue != null && p.revenue > 0
            ? (p.capex / p.revenue) * 100
            : null,
      })),
    [history],
  );

  const keys = useMemo(
    () =>
      view === "intensity"
        ? (["intensity"] as const)
        : view === "quality"
          ? (["profit", "ocf"] as const)
          : (["ocf", "capex", "fcf"] as const),
    [view],
  );

  const available = useMemo(
    () => data.some((row) => keys.some((key) => row[key] != null)),
    [data, keys],
  );

  const formatValue = (n: number | null | undefined) =>
    view === "intensity"
      ? formatPercentEs(n, 1)
      : formatCompactCurrencyEs(n, currency, 2);

  const formatAxisTick = (n: number) =>
    view === "intensity"
      ? `${n}%`
      : formatCompactCurrencyEs(n, currency, 1);

  return (
    <section
      aria-label="Inversión y generación de efectivo"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      {/* Cabecera y modos en una sola fila scrollable */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-white/[0.06]">
        <h2 className="text-sm font-semibold text-white">
          Inversión y generación de efectivo
        </h2>

        <div className="relative max-w-full sm:max-w-none">
          <div
            role="tablist"
            aria-label="Modo del gráfico de inversión"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar pr-6 sm:pr-0"
          >
            {VIEW_MODES.map((mode) => {
              const selected = view === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setView(mode.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                    selected
                      ? "bg-sky-500/15 text-sky-200 border border-sky-400/30"
                      : "text-zinc-400 hover:text-zinc-200 border border-transparent hover:bg-white/[0.04]"
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#0e131f] to-transparent sm:hidden"
          />
        </div>
      </div>

      <p className="text-[11px] text-zinc-400">
        {view === "intensity"
          ? "Porcentaje sobre ingresos publicados"
          : `Importes publicados en ${currency} · Escala abreviada`}
      </p>

      {available ? (
        <div className="w-full min-h-[240px] min-w-0">
          <ResponsiveContainer width="100%" height={240} minWidth={0}>
            <BarChart
              data={data}
              margin={{ top: 10, right: 8, left: 0, bottom: 4 }}
              barGap={4}
              barCategoryGap="20%"
            >
              <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fontSize: 11, fill: "#a1a1aa" }}
                axisLine={false}
                tickLine={false}
                minTickGap={14}
              />
              <YAxis
                width={70}
                tick={{ fontSize: 11, fill: "#a1a1aa" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(n) => formatAxisTick(Number(n))}
              />
              <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
              <Tooltip
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className="rounded-lg border border-white/[0.1] bg-[#080b11]/95 px-3 py-2 shadow-xl text-xs space-y-1.5">
                      <p className="font-semibold text-white font-mono tabular-nums">
                        {label}
                      </p>
                      <div className="space-y-1">
                        {payload.map((entry) => {
                          const key = String(entry.dataKey ?? "");
                          const val =
                            typeof entry.value === "number" ? entry.value : null;
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-4"
                            >
                              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                                <span
                                  className="w-2 h-2 rounded-sm shrink-0"
                                  style={{ backgroundColor: entry.color }}
                                  aria-hidden="true"
                                />
                                <span>{SERIES_LABELS[key] || entry.name}</span>
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-white">
                                {formatValue(val)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: 11, paddingTop: 6 }}
                iconType="square"
                iconSize={8}
              />

              {view === "intensity" && (
                <Bar
                  dataKey="intensity"
                  name="CapEx / ingresos"
                  fill="#fbbf24"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={32}
                  isAnimationActive={false}
                />
              )}

              {view === "quality" && (
                <Bar
                  dataKey="profit"
                  name="Beneficio neto"
                  fill="#94a3b8"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              )}

              {view !== "intensity" && (
                <Bar
                  dataKey="ocf"
                  name="Flujo operativo"
                  fill="#34d399"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              )}

              {view === "amount" && (
                <Bar
                  dataKey="capex"
                  name="CapEx (desembolso)"
                  fill="#fbbf24"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              )}

              {view === "amount" && (
                <Bar
                  dataKey="fcf"
                  name="Flujo libre"
                  fill="#38bdf8"
                  radius={[3, 3, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-xs text-zinc-400 py-8 text-center">
          Sin datos publicados suficientes para esta comparación.
        </p>
      )}

      {available && (
        <details className="text-xs text-zinc-400">
          <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
            Ver datos por período
          </summary>
          <div className="overflow-x-auto mt-2.5">
            <table className="w-full text-left whitespace-nowrap border-collapse text-xs">
              <caption className="sr-only">
                Datos del gráfico de inversión y caja
              </caption>
              <thead>
                <tr className="border-b border-white/[0.07] text-zinc-400">
                  <th className="py-2 pr-3 font-medium">Período</th>
                  {keys.map((key) => (
                    <th key={key} className="py-2 px-2 text-right font-medium">
                      {TABLE_HEADERS[key]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data.map((row, i) => (
                  <tr
                    key={`${row.period}-${i}`}
                    tabIndex={0}
                    className="hover:bg-white/[0.02] focus-visible:outline-none focus-visible:bg-white/[0.04]"
                  >
                    <th className="py-2 pr-3 font-normal font-mono tabular-nums text-zinc-300">
                      {row.period}
                    </th>
                    {keys.map((key) => {
                      const value = row[key];
                      return (
                        <td
                          key={key}
                          className="py-2 px-2 text-right font-mono tabular-nums text-zinc-200"
                        >
                          {formatValue(value)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <p className="text-[11px] text-zinc-400 leading-relaxed pt-2 border-t border-white/[0.06]">
        {view === "quality"
          ? "El flujo operativo mide efectivo antes de invertir en activos de capital. Puede diferir del beneficio por amortizaciones, circulante y otras partidas."
          : view === "intensity"
            ? "Proporción de ingresos dedicada al CapEx. Compárala con ejercicios anteriores y empresas comparables."
            : "CapEx se muestra como desembolso positivo. Flujo libre ≈ flujo operativo − CapEx; puede variar según definiciones del proveedor."}
      </p>
    </section>
  );
}
