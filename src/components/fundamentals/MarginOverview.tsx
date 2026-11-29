"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatPercentEs } from "@/lib/fundamentalFormat";
import type { FundamentalHistoryPoint } from "@/types/fundamentals";

const METRICS = [
  { key: "grossMargin", label: "Margen bruto", shortLabel: "Bruto", color: "#38bdf8" },
  { key: "operatingMargin", label: "Margen operativo", shortLabel: "Operativo", color: "#34d399" },
  { key: "netMargin", label: "Margen neto", shortLabel: "Neto", color: "#fbbf24" },
] as const;

interface MarginOverviewProps {
  history: FundamentalHistoryPoint[];
  embedded?: boolean;
}

export default function MarginOverview({
  history,
  embedded = false,
}: MarginOverviewProps) {
  const latest = history.at(-1);

  const hasData = useMemo(
    () => history.some((p) => METRICS.some((m) => p[m.key] != null)),
    [history],
  );

  const hasNegative = useMemo(
    () =>
      history.some((p) =>
        METRICS.some((m) => {
          const val = p[m.key];
          return typeof val === "number" && val < 0;
        }),
      ),
    [history],
  );

  const content = (
    <div className="space-y-4 font-sans">
      {!embedded && (
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <h2 className="text-sm font-semibold text-white">
            De cada 100 de ventas
          </h2>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {latest?.period || "Sin período"}
          </span>
        </div>
      )}

      {/* Banda hairline de 3 columnas */}
      <div className="grid grid-cols-3 divide-x divide-white/[0.06] border-y border-white/[0.06] py-2.5">
        {METRICS.map((m) => {
          const val = latest?.[m.key] ?? null;
          return (
            <div key={m.key} className="px-2 sm:px-3 first:pl-0 last:pr-0">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: m.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{m.shortLabel}</span>
              </div>
              <p className="mt-1 text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
                {formatPercentEs(val, 1)}
              </p>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-zinc-400 leading-relaxed">
        Proporción sobre ingresos en{" "}
        <span className="font-mono tabular-nums text-zinc-300">
          {latest?.period || "último período"}
        </span>
        . Son niveles distintos de rentabilidad, no componentes sumables.
      </p>

      {hasData ? (
        <div className="w-full min-h-[230px] min-w-0">
          <ResponsiveContainer width="100%" height={230} minWidth={0}>
            <LineChart
              data={history}
              margin={{ top: 10, right: 12, bottom: 4, left: 0 }}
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
                width={46}
                tick={{ fontSize: 11, fill: "#a1a1aa" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `${v}%`}
              />
              {hasNegative && (
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.2)" />
              )}
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  return (
                    <div className="rounded-lg border border-white/[0.1] bg-[#080b11]/95 px-3 py-2 shadow-xl text-xs space-y-1.5">
                      <p className="font-semibold text-white font-mono tabular-nums">
                        {label}
                      </p>
                      <div className="space-y-1">
                        {payload.map((entry) => {
                          const numericVal =
                            typeof entry.value === "number" ? entry.value : null;
                          return (
                            <div
                              key={String(entry.dataKey)}
                              className="flex items-center justify-between gap-4"
                            >
                              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: entry.color }}
                                  aria-hidden="true"
                                />
                                <span>{entry.name}</span>
                              </span>
                              <span className="font-mono tabular-nums font-semibold text-white">
                                {formatPercentEs(numericVal, 1)}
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
                iconType="circle"
                iconSize={8}
              />
              {METRICS.map((m) => (
                <Line
                  key={m.key}
                  type="monotone"
                  dataKey={m.key}
                  name={m.shortLabel}
                  stroke={m.color}
                  strokeWidth={2}
                  dot={{ r: 3, fill: "#0e131f", strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-xs text-zinc-400 py-8 text-center">
          Sin márgenes publicados suficientes para mostrar la evolución.
        </p>
      )}

      <details className="text-xs text-zinc-400 pt-1">
        <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
          Ver tabla de márgenes por período
        </summary>
        <div className="overflow-x-auto mt-2.5">
          <table className="w-full text-right text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/[0.07] text-zinc-400">
                <th className="py-2 pr-2 text-left font-medium">Período</th>
                {METRICS.map((m) => (
                  <th className="py-2 px-2 font-medium" key={m.key}>
                    {m.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {history.map((p) => (
                <tr key={p.date}>
                  <th className="py-2 pr-2 text-left font-normal text-zinc-300 font-mono tabular-nums">
                    {p.period}
                  </th>
                  {METRICS.map((m) => (
                    <td
                      className="py-2 px-2 font-mono tabular-nums text-zinc-200"
                      key={m.key}
                    >
                      {formatPercentEs(p[m.key], 1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );

  if (embedded) return content;

  return (
    <section
      aria-label="Comparativa de márgenes"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5"
    >
      {content}
    </section>
  );
}
