"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Target, Users } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDecimalEs, formatPercentEs, formatPriceEs, formatShortDateEs } from "@/lib/fundamentalFormat";
import type { AnalystConsensusData } from "@/types/fundamentals";

type RangeKey = "6M" | "1A" | "3A" | "5A" | "MAX";

const RANGES: { id: RangeKey; label: string; days: number | null }[] = [
  { id: "6M", label: "6M", days: 185 },
  { id: "1A", label: "1A", days: 370 },
  { id: "3A", label: "3A", days: 1100 },
  { id: "5A", label: "5A", days: 1850 },
  { id: "MAX", label: "Máx", days: null },
];

export default function AnalystConsensusCard({ ticker }: { ticker: string }) {
  const [range, setRange] = useState<RangeKey>("1A");

  const { data, isPending, error, refetch } = useQuery<AnalystConsensusData>({
    queryKey: ["fundamentals-consensus", ticker],
    queryFn: async () => {
      const res = await fetch(`/api/fundamentals/consensus?ticker=${encodeURIComponent(ticker)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Consenso no disponible");
      return json;
    },
    staleTime: 6 * 60 * 60_000,
    retry: false,
  });

  const filteredSeries = useMemo(() => {
    const all = data?.series || [];
    if (all.length === 0) return [];
    const cfg = RANGES.find((r) => r.id === range);
    if (!cfg?.days) return all;
    const lastTime = new Date(all[all.length - 1].date).getTime();
    const cutoff = lastTime - cfg.days * 86_400_000;
    return all.filter((pt) => new Date(pt.date).getTime() >= cutoff);
  }, [data, range]);

  const distSegments = useMemo(() => {
    if (!data || data.distributionTotal <= 0) return [];
    const total = data.distributionTotal;
    const d = data.distribution;
    return [
      { key: "strongBuy", label: "Compra fuerte", count: d.strongBuy, pct: (d.strongBuy / total) * 100, bar: "bg-emerald-500", dot: "bg-emerald-500" },
      { key: "buy", label: "Compra", count: d.buy, pct: (d.buy / total) * 100, bar: "bg-emerald-400/70", dot: "bg-emerald-400/70" },
      { key: "hold", label: "Mantener", count: d.hold, pct: (d.hold / total) * 100, bar: "bg-zinc-400/70", dot: "bg-zinc-400" },
      { key: "sell", label: "Venta", count: d.sell, pct: (d.sell / total) * 100, bar: "bg-amber-400", dot: "bg-amber-400" },
      { key: "strongSell", label: "Venta fuerte", count: d.strongSell, pct: (d.strongSell / total) * 100, bar: "bg-rose-500", dot: "bg-rose-500" },
    ];
  }, [data]);

  const scoreTone =
    data?.consensusScore == null
      ? "text-zinc-300"
      : data.consensusScore >= 70
        ? "text-emerald-400"
        : data.consensusScore >= 45
          ? "text-amber-300"
          : "text-rose-400";

  return (
    <section
      aria-label="Consenso de analistas e histórico de precio objetivo"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Target className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white truncate">
            Recomendaciones e histórico de precio objetivo
          </h2>
        </div>
        {data?.updatedAt && (
          <span className="text-[11px] font-mono tabular-nums text-zinc-400">
            Actualizado {formatShortDateEs(data.updatedAt)}
          </span>
        )}
      </div>

      {isPending && (
        <div className="space-y-3 py-2 animate-pulse">
          <div className="h-14 rounded-lg bg-white/[0.04]" />
          <div className="h-6 rounded-lg bg-white/[0.04]" />
          <div className="h-48 rounded-lg bg-white/[0.04]" />
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-amber-300 flex items-center gap-2">
          <span>{error.message}</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="underline text-sky-300 hover:text-sky-200"
          >
            Reintentar
          </button>
        </p>
      )}

      {data && (
        <>
          {/* Top KPI Summary (Score + 2x2 mobile / 5-col desktop) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pb-3 border-b border-white/[0.06]">
            <div className="col-span-2 sm:col-span-1 flex sm:flex-col items-baseline sm:items-start justify-between gap-1 rounded-lg bg-white/[0.025] border border-white/[0.06] p-3">
              <div className="flex items-baseline gap-1">
                <span className={`text-2xl font-bold font-mono tabular-nums ${scoreTone}`}>
                  {data.consensusScore ?? "—"}
                </span>
                <span className="text-xs text-zinc-400 font-mono">/100</span>
              </div>
              <span className="text-xs text-zinc-300 font-medium">{data.consensusLabel}</span>
            </div>

            <div className="rounded-lg bg-white/[0.02] border border-white/[0.05] p-3">
              <span className="text-[11px] text-zinc-400 block">Precio actual</span>
              <span className="mt-0.5 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
                {formatPriceEs(data.currentPrice, data.currency)}
              </span>
            </div>

            <div className="rounded-lg bg-white/[0.02] border border-white/[0.05] p-3">
              <span className="text-[11px] text-zinc-400 block">Objetivo medio</span>
              <span className="mt-0.5 block text-sm sm:text-base font-semibold font-mono tabular-nums text-sky-300">
                {formatPriceEs(data.targetMeanPrice, data.currency)}
              </span>
            </div>

            <div className="rounded-lg bg-white/[0.02] border border-white/[0.05] p-3">
              <span className="text-[11px] text-zinc-400 block">Potencial implícito</span>
              <span
                className={`mt-0.5 block text-sm sm:text-base font-semibold font-mono tabular-nums ${
                  data.upsidePct == null
                    ? "text-zinc-400"
                    : data.upsidePct >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                }`}
              >
                {formatPercentEs(data.upsidePct, 1, true)}
              </span>
            </div>

            <div className="rounded-lg bg-white/[0.02] border border-white/[0.05] p-3">
              <span className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Users className="w-3 h-3" aria-hidden="true" />
                Analistas
              </span>
              <span className="mt-0.5 block text-sm sm:text-base font-semibold font-mono tabular-nums text-white">
                {data.numberOfAnalysts ?? "—"}
              </span>
            </div>
          </div>

          {/* Segmented Recommendation Distribution Bar */}
          {distSegments.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span className="font-medium">Distribución de recomendaciones</span>
                <span className="font-mono text-zinc-400 tabular-nums">
                  {data.distributionTotal} opiniones
                </span>
              </div>
              <div
                className="flex h-6 w-full overflow-hidden rounded-lg bg-white/[0.05] gap-0.5"
                role="img"
                aria-label="Barra horizontal de distribución de recomendaciones de analistas"
              >
                {distSegments
                  .filter((s) => s.count > 0)
                  .map((seg) => (
                    <div
                      key={seg.key}
                      style={{ flexGrow: seg.count, flexBasis: 0, minWidth: "4px" }}
                      className={`${seg.bar} flex items-center justify-center text-[11px] font-mono font-semibold text-zinc-950 transition-opacity`}
                      title={`${seg.label}: ${seg.count} (${seg.pct.toFixed(0)} %)`}
                    >
                      {seg.pct >= 10 ? seg.count : ""}
                    </div>
                  ))}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-zinc-300">
                {distSegments.map((seg) => (
                  <span key={seg.key} className="inline-flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-sm ${seg.dot}`} aria-hidden="true" />
                    <span className="text-zinc-400">{seg.label}</span>
                    <span className="font-mono tabular-nums font-semibold text-white">
                      {seg.count}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      ({Math.round(seg.pct)}%)
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Historical Target Price vs Market Price Chart */}
          {filteredSeries.length > 1 && (
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-1.5">
                  <span className="text-zinc-400">
                    Mercado:{" "}
                    <strong className="font-mono text-white tabular-nums">
                      {formatPriceEs(data.currentPrice, data.currency)}
                    </strong>
                  </span>
                  <span className="text-zinc-400">
                    Consenso:{" "}
                    <strong className="font-mono text-sky-300 tabular-nums">
                      {formatPriceEs(data.targetMeanPrice, data.currency)}
                    </strong>
                  </span>
                  {data.upsidePct != null && (
                    <span className="text-zinc-400">
                      Diferencia:{" "}
                      <strong
                        className={`font-mono tabular-nums ${
                          data.upsidePct >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {formatPercentEs(data.upsidePct, 1, true)}
                      </strong>
                    </span>
                  )}
                </div>

                <div
                  className="inline-flex items-center gap-1 rounded-lg bg-[#080b11] border border-white/[0.07] p-0.5"
                  role="group"
                  aria-label="Rango temporal del histórico de consenso"
                >
                  {RANGES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setRange(r.id)}
                      aria-pressed={range === r.id}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors ${
                        range === r.id
                          ? "bg-white/[0.1] text-white font-semibold"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-56 sm:h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={filteredSeries}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(255,255,255,0.06)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                      tickLine={false}
                      minTickGap={34}
                    />
                    <YAxis
                      domain={["auto", "auto"]}
                      tick={{ fill: "#94a3b8", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) => {
                        const raw = Number(v);
                        const n =
                          data.currency === "GBp" || data.currency === "GBX" ? raw / 100 : raw;
                        return Math.abs(n) < 20 ? formatDecimalEs(n, 1) : `${Math.round(n)}`;
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0a0e17",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: "10px",
                        fontSize: "12px",
                      }}
                      formatter={(val, name) => [
                        formatPriceEs(typeof val === "number" ? val : null, data.currency),
                        name === "price" ? "Precio mercado" : "Objetivo consenso",
                      ]}
                    />
                    {filteredSeries.filter((p) => p.targetPrice != null).length < 2 &&
                      data.targetMeanPrice != null && (
                        <ReferenceLine
                          y={data.targetMeanPrice}
                          stroke="#38bdf8"
                          strokeDasharray="5 4"
                          strokeWidth={1.8}
                        />
                      )}
                    <Line
                      type="monotone"
                      dataKey="targetPrice"
                      name="targetPrice"
                      stroke="#38bdf8"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={
                        filteredSeries.filter((p) => p.targetPrice != null).length < 2
                          ? { r: 3.5, fill: "#38bdf8" }
                          : false
                      }
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="price"
                      name="price"
                      stroke="#f1f5f9"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              <p className="text-[11px] text-zinc-400 leading-relaxed">
                {data.targetHistoryMethodology}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
