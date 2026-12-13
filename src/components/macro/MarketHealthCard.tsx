"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, ShieldAlert, TrendingUp, TrendingDown } from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDecimalEs, formatPercentEs } from "@/lib/fundamentalFormat";
import type { MarketBreadthData } from "@/app/api/macro/breadth/route";

type MainTab = "breadth" | "risk";
type BreadthChartMode = "ad" | "mcclellan";
type RangeKey = "3M" | "6M" | "1A";

const RANGE_DAYS: Record<RangeKey, number> = {
  "3M": 63,
  "6M": 126,
  "1A": 252,
};

const TONE_BADGE: Record<MarketBreadthData["diagnosis"]["tone"], string> = {
  emerald: "bg-emerald-500/15 border-emerald-400/35 text-emerald-300",
  amber: "bg-amber-500/15 border-amber-400/35 text-amber-300",
  rose: "bg-rose-500/15 border-rose-400/35 text-rose-300",
  sky: "bg-sky-500/15 border-sky-400/35 text-sky-300",
  zinc: "bg-white/[0.06] border-white/[0.12] text-zinc-200",
};

function shortDate(iso: string) {
  const parts = iso.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}` : iso;
}

export default function MarketHealthCard() {
  const [tab, setTab] = useState<MainTab>("breadth");
  const [breadthChart, setBreadthChart] = useState<BreadthChartMode>("ad");
  const [range, setRange] = useState<RangeKey>("6M");
  const [selectedRatioId, setSelectedRatioId] = useState<string>("rsp_spy");

  const { data, isPending, error, refetch } = useQuery<MarketBreadthData>({
    queryKey: ["macro-market-breadth"],
    queryFn: async () => {
      const res = await fetch("/api/macro/breadth");
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "No se pudo cargar la salud del mercado");
      return json;
    },
    staleTime: 60 * 60_000,
    retry: false,
  });

  const slicedBreadth = useMemo(() => {
    const all = data?.breadth?.series || [];
    return all.slice(-RANGE_DAYS[range]);
  }, [data, range]);

  const activeRatio = useMemo(() => {
    const list = data?.risk?.ratios || [];
    return list.find((r) => r.id === selectedRatioId) || list[0] || null;
  }, [data, selectedRatioId]);

  const slicedRatio = useMemo(() => {
    const all = activeRatio?.series || [];
    return all.slice(-RANGE_DAYS[range]);
  }, [activeRatio, range]);

  const ratioDigits = useMemo(() => {
    if (slicedRatio.length < 2) return 2;
    const vals = slicedRatio.map((p) => p.ratio);
    const span = Math.max(...vals) - Math.min(...vals);
    return span < 0.12 ? 3 : 2;
  }, [slicedRatio]);

  return (
    <section
      aria-label="Salud del Mercado: amplitud y apetito por el riesgo"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 backdrop-blur-[2px] p-3 sm:p-4 space-y-2.5 font-sans"
    >
      {/* Cabecera compacta en una sola fila */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.06]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Activity className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          <h2 className="text-[13px] sm:text-sm font-semibold text-white truncate">
            Salud del Mercado
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Vista de salud del mercado"
          className="inline-flex items-center shrink-0 rounded-lg bg-[#080b11]/85 border border-white/[0.07] p-0.5 text-[10.5px] font-mono"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "breadth"}
            onClick={() => setTab("breadth")}
            className={`px-2 py-0.5 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 ${
              tab === "breadth"
                ? "bg-white/[0.12] text-white font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Amplitud
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "risk"}
            onClick={() => setTab("risk")}
            className={`px-2 py-0.5 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
              tab === "risk"
                ? "bg-white/[0.12] text-white font-semibold"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Riesgo
            {data?.risk ? ` ${data.risk.riskOnCount}/${data.risk.totalRatios}` : ""}
          </button>
        </div>
      </div>

      {/* Estados de carga y error */}
      {isPending && (
        <div className="space-y-2 animate-pulse motion-reduce:animate-none" aria-busy="true">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-11 rounded-lg bg-white/[0.03]" />
            ))}
          </div>
          <div className="h-40 rounded-lg bg-white/[0.03]" />
        </div>
      )}

      {error && !data && (
        <div role="alert" className="text-xs text-amber-300 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            {error.message}
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            className="underline text-sky-300 hover:text-sky-200"
          >
            Reintentar
          </button>
        </div>
      )}

      {data && (
        <>
          {/* Badge de diagnóstico + resumen compacto */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] leading-snug">
            <span
              className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-medium shrink-0 ${
                TONE_BADGE[data.diagnosis.tone]
              }`}
            >
              {data.diagnosis.label}
            </span>
            <p className="text-zinc-400 flex-1 min-w-[200px]">{data.diagnosis.summary}</p>
          </div>

          {tab === "breadth" ? (
            <div className="space-y-2.5">
              {/* 4 KPIs compactos (2x2 móvil / 4 cols desktop) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/60 px-2.5 py-1.5">
                  <span className="text-[10px] text-zinc-400 block leading-tight">Sobre SMA 50</span>
                  <div className="mt-0.5 flex items-baseline justify-between gap-1">
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        (data.breadth.pctAboveSma50 ?? 50) >= 55
                          ? "text-emerald-400"
                          : (data.breadth.pctAboveSma50 ?? 50) <= 35
                            ? "text-rose-400"
                            : "text-white"
                      }`}
                    >
                      {formatPercentEs(data.breadth.pctAboveSma50, 1)}
                    </span>
                    <span className="text-[9.5px] text-zinc-500 font-mono truncate">corto</span>
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/60 px-2.5 py-1.5">
                  <span className="text-[10px] text-zinc-400 block leading-tight">Sobre SMA 200</span>
                  <div className="mt-0.5 flex items-baseline justify-between gap-1">
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        (data.breadth.pctAboveSma200 ?? 50) >= 55
                          ? "text-emerald-400"
                          : (data.breadth.pctAboveSma200 ?? 50) <= 40
                            ? "text-rose-400"
                            : "text-white"
                      }`}
                    >
                      {formatPercentEs(data.breadth.pctAboveSma200, 1)}
                    </span>
                    <span className="text-[9.5px] text-zinc-500 font-mono truncate">fondo</span>
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/60 px-2.5 py-1.5">
                  <span className="text-[10px] text-zinc-400 block leading-tight">Máx / Mín (52s)</span>
                  <div className="mt-0.5 flex items-baseline justify-between gap-1">
                    <span className="text-sm font-semibold font-mono tabular-nums">
                      <span className="text-emerald-400">{data.breadth.newHighs52w}</span>
                      <span className="text-zinc-500 mx-0.5">/</span>
                      <span className="text-rose-400">{data.breadth.newLows52w}</span>
                    </span>
                    <span className="text-[9.5px] text-zinc-500 font-mono tabular-nums truncate">
                      +{data.breadth.advancers}/-{data.breadth.decliners}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/60 px-2.5 py-1.5">
                  <span className="text-[10px] text-zinc-400 block leading-tight">Osc. McClellan</span>
                  <div className="mt-0.5 flex items-baseline justify-between gap-1">
                    <span
                      className={`text-sm font-semibold font-mono tabular-nums ${
                        data.breadth.mcclellan == null
                          ? "text-zinc-400"
                          : data.breadth.mcclellan >= 0
                            ? "text-emerald-400"
                            : "text-rose-400"
                      }`}
                    >
                      {data.breadth.mcclellan != null
                        ? `${data.breadth.mcclellan > 0 ? "+" : ""}${formatDecimalEs(data.breadth.mcclellan, 1)}`
                        : "—"}
                    </span>
                    <span className="text-[9.5px] text-zinc-500 font-mono truncate">
                      {(data.breadth.mcclellan ?? 0) <= -45
                        ? "sobreventa"
                        : (data.breadth.mcclellan ?? 0) >= 45
                          ? "sobrecompra"
                          : "impulso"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Controles de gráfica de amplitud */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="inline-flex items-center gap-1 text-[10.5px]">
                  <button
                    type="button"
                    onClick={() => setBreadthChart("ad")}
                    aria-pressed={breadthChart === "ad"}
                    className={`px-2 py-0.5 rounded-md border transition-colors whitespace-nowrap ${
                      breadthChart === "ad"
                        ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200 font-medium"
                        : "border-white/[0.07] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Línea A/D vs S&amp;P
                  </button>
                  <button
                    type="button"
                    onClick={() => setBreadthChart("mcclellan")}
                    aria-pressed={breadthChart === "mcclellan"}
                    className={`px-2 py-0.5 rounded-md border transition-colors whitespace-nowrap ${
                      breadthChart === "mcclellan"
                        ? "bg-sky-500/15 border-sky-400/35 text-sky-200 font-medium"
                        : "border-white/[0.07] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    McClellan
                  </button>
                </div>

                <div className="inline-flex items-center gap-0.5 rounded-md bg-[#080b11] border border-white/[0.07] p-0.5 text-[10.5px] font-mono">
                  {(["3M", "6M", "1A"] as RangeKey[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      aria-pressed={range === r}
                      className={`px-1.5 py-0.5 rounded transition-colors ${
                        range === r
                          ? "bg-white/[0.12] text-white font-semibold"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Gráfica de amplitud */}
              <div className="h-40 sm:h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {breadthChart === "ad" ? (
                    <ComposedChart
                      data={slicedBreadth}
                      margin={{ top: 8, right: 4, left: 0, bottom: 2 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(255,255,255,0.05)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tickFormatter={shortDate}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                        tickLine={false}
                        minTickGap={34}
                      />
                      <YAxis
                        yAxisId="sp"
                        domain={["auto", "auto"]}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                        tickFormatter={(v) => `${Math.round(Number(v))}`}
                      />
                      <YAxis
                        yAxisId="ad"
                        orientation="right"
                        domain={["auto", "auto"]}
                        tick={{ fill: "#34d399", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={42}
                        tickFormatter={(v) => `${Math.round(Number(v))}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#0a0e17",
                          border: "1px solid rgba(255,255,255,0.12)",
                          borderRadius: "10px",
                          fontSize: "11px",
                        }}
                        labelStyle={{ color: "#94a3b8", marginBottom: "2px" }}
                        labelFormatter={(l) => `Fecha: ${l}`}
                        formatter={(val, name) => [
                          name === "sp500"
                            ? formatDecimalEs(Number(val), 1)
                            : `${Number(val) > 0 ? "+" : ""}${formatDecimalEs(Number(val), 0)}`,
                          name === "sp500" ? "S&P 500" : "Línea A/D acum.",
                        ]}
                      />
                      <Area
                        yAxisId="ad"
                        type="monotone"
                        dataKey="adLine"
                        name="adLine"
                        stroke="#34d399"
                        strokeWidth={1.8}
                        fill="rgba(52, 211, 153, 0.1)"
                        dot={false}
                        animationDuration={320}
                      />
                      <Line
                        yAxisId="sp"
                        type="monotone"
                        dataKey="sp500"
                        name="sp500"
                        stroke="#f1f5f9"
                        strokeWidth={1.8}
                        dot={false}
                        animationDuration={320}
                      />
                    </ComposedChart>
                  ) : (
                    <BarChart
                      data={slicedBreadth}
                      margin={{ top: 8, right: 6, left: 0, bottom: 2 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(255,255,255,0.05)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="date"
                        tickFormatter={shortDate}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                        tickLine={false}
                        minTickGap={34}
                      />
                      <YAxis
                        domain={["auto", "auto"]}
                        tick={{ fill: "#94a3b8", fontSize: 10 }}
                        axisLine={false}
                        tickLine={false}
                        width={38}
                      />
                      <ReferenceLine y={0} stroke="rgba(255,255,255,0.22)" />
                      <ReferenceLine y={50} stroke="rgba(245,158,11,0.35)" strokeDasharray="4 4" />
                      <ReferenceLine y={-50} stroke="rgba(56,189,248,0.4)" strokeDasharray="4 4" />
                      <Tooltip
                        cursor={{ fill: "rgba(255,255,255,0.08)" }}
                        contentStyle={{
                          backgroundColor: "#0a0e17",
                          border: "1px solid rgba(255,255,255,0.12)",
                          borderRadius: "10px",
                          fontSize: "11px",
                        }}
                        labelStyle={{ color: "#94a3b8", marginBottom: "2px" }}
                        itemStyle={{ color: "#e2e8f0" }}
                        labelFormatter={(l) => `Fecha: ${l}`}
                        formatter={(val) => [
                          `${Number(val) > 0 ? "+" : ""}${formatDecimalEs(Number(val), 1)}`,
                          "Oscilador McClellan",
                        ]}
                      />
                      <Bar dataKey="mcclellan" fill="#38bdf8" radius={[2, 2, 0, 0]} animationDuration={320}>
                        {slicedBreadth.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={(entry.mcclellan ?? 0) >= 0 ? "#34d399" : "#f43f5e"}
                            fillOpacity={0.85}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10px] text-zinc-500">
                {breadthChart === "ad" && (
                  <div className="inline-flex items-center gap-2.5 font-mono text-zinc-400">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-0.5 bg-slate-100 rounded-full" aria-hidden="true" />
                      <span>S&amp;P 500</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-0.5 bg-emerald-400 rounded-full" aria-hidden="true" />
                      <span className="text-emerald-300/90">Línea A/D</span>
                    </span>
                  </div>
                )}
                <span>{data.sampleSize} val. S&amp;P 100 (11 sect.)</span>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* 4 tarjetas interactivas compactas Risk-On / Risk-Off */}
              <div className="grid grid-cols-2 gap-1.5">
                {data.risk.ratios.map((r) => {
                  const selected = activeRatio?.id === r.id;
                  const isOn = r.status === "risk_on";
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRatioId(r.id)}
                      className={`text-left rounded-lg border px-2.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                        selected
                          ? "border-sky-400/40 bg-sky-500/[0.08]"
                          : "border-white/[0.06] bg-[#080b11]/60 hover:bg-white/[0.04]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-semibold text-white whitespace-nowrap">
                          {r.label.replace(/\s*\/\s*/g, "/")}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9.5px] font-medium whitespace-nowrap shrink-0 ${
                            isOn
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {isOn ? (
                            <TrendingUp className="w-2.5 h-2.5" aria-hidden="true" />
                          ) : (
                            <TrendingDown className="w-2.5 h-2.5" aria-hidden="true" />
                          )}
                          <span>{isOn ? "Ofens." : "Defens."}</span>
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1.5">
                        <span className="text-[10px] text-zinc-400 truncate">{r.title}</span>
                        <span
                          className={`text-[10px] font-mono tabular-nums shrink-0 ${
                            (r.change20dPct ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {formatPercentEs(r.change20dPct, 1, true)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Gráfica de la ratio seleccionada vs su SMA 50 */}
              {activeRatio && slicedRatio.length > 1 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-semibold text-white">
                        {activeRatio.label.replace(/\s*\/\s*/g, "/")}
                      </span>
                      <span className="text-zinc-400 ml-1.5 text-[10px]">
                        {activeRatio.subtitle} · SMA 50
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-0.5 shrink-0 rounded-md bg-[#080b11] border border-white/[0.07] p-0.5 text-[10.5px] font-mono">
                      {(["3M", "6M", "1A"] as RangeKey[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRange(r)}
                          aria-pressed={range === r}
                          className={`px-1.5 py-0.5 rounded transition-colors ${
                            range === r
                              ? "bg-white/[0.12] text-white font-semibold"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="h-36 sm:h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={slicedRatio}
                        margin={{ top: 6, right: 8, left: 0, bottom: 2 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(255,255,255,0.05)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="date"
                          tickFormatter={shortDate}
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                          tickLine={false}
                          minTickGap={34}
                        />
                        <YAxis
                          domain={["auto", "auto"]}
                          tick={{ fill: "#94a3b8", fontSize: 10 }}
                          axisLine={false}
                          tickLine={false}
                          width={ratioDigits === 3 ? 52 : 46}
                          tickFormatter={(v) => formatDecimalEs(Number(v), ratioDigits)}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#0a0e17",
                            border: "1px solid rgba(255,255,255,0.12)",
                            borderRadius: "10px",
                            fontSize: "11px",
                          }}
                          labelStyle={{ color: "#94a3b8", marginBottom: "2px" }}
                          labelFormatter={(l) => `Fecha: ${l}`}
                          formatter={(val, name) => [
                            formatDecimalEs(Number(val), 3),
                            name === "ratio" ? activeRatio.label : "Media 50d",
                          ]}
                        />
                        <Line
                          type="monotone"
                          dataKey="sma50"
                          name="sma50"
                          stroke="#94a3b8"
                          strokeWidth={1.4}
                          strokeDasharray="4 4"
                          dot={false}
                          animationDuration={320}
                        />
                        <Line
                          type="monotone"
                          dataKey="ratio"
                          name="ratio"
                          stroke={activeRatio.status === "risk_on" ? "#34d399" : "#fb7185"}
                          strokeWidth={2}
                          dot={false}
                          animationDuration={320}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
