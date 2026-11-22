"use client";

import { useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  TrendingUp,
  TrendingDown,
  RotateCw,
  Users,
  Landmark,
  ChevronDown,
  ChevronUp,
  Maximize2,
  X,
  Search,
} from "lucide-react";
import { InsiderTradingData } from "@/lib/insiderTradingServer";

interface InsiderTradingChartProps {
  ticker: string;
}

const formatUsd = (val: number) => {
  if (Math.abs(val) >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(val) >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `$${(val / 1_000).toFixed(1)}k`;
  return `$${val.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
};

export default function InsiderTradingChart({ ticker }: InsiderTradingChartProps) {
  const [period, setPeriod] = useState<"6m" | "1y" | "2y">("1y");
  const [source, setSource] = useState<"insiders" | "congress">("insiders");
  const [showTable, setShowTable] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState("");
  const [isInteracting, setIsInteracting] = useState(false);

  // Manejo de tecla ESC para cerrar el modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isModalOpen) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModalOpen]);

  const { data, isPending, error, refetch, isFetching } = useQuery<InsiderTradingData>({
    queryKey: ["company-insiders", ticker, period, source],
    queryFn: async () => {
      const res = await fetch(
        `/api/fundamentals/insiders?ticker=${encodeURIComponent(ticker)}&period=${period}&source=${source}`
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Operaciones no disponibles");
      return json;
    },
    staleTime: 60 * 60_000,
  });

  const timeline = data?.timeline || [];
  const summary = data?.summary;
  const transactions = data?.transactions || [];

  const isCongress = source === "congress";
  const sourceTitle = isCongress ? "Congreso de EE.UU. (STOCK Act)" : "Altos Cargos (SEC Form 4)";
  const sourceSubtitle = isCongress
    ? "Compras y ventas declaradas por senadores y congresistas de EE.UU."
    : "Compras y ventas de CEOs, CFOs y directores sobre la curva";

  // Filtrado de transacciones para el modal
  const filteredModalTransactions = useMemo(() => {
    if (!modalSearch.trim()) return transactions;
    const q = modalSearch.toLowerCase();
    return transactions.filter(
      (tx) =>
        tx.insider.toLowerCase().includes(q) ||
        tx.position.toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q) ||
        tx.text.toLowerCase().includes(q)
    );
  }, [transactions, modalSearch]);

  const diagnosis = useMemo(() => {
    if (!summary) return { label: "Sin Datos", color: "text-zinc-400", icon: null };
    if (summary.buyCount > summary.sellCount) {
      return {
        label: isCongress ? "Compras Políticas" : "Acumulación Directiva",
        color: "text-emerald-400",
        icon: <TrendingUp className="w-3.5 h-3.5 text-emerald-400 inline" />,
      };
    }
    if (summary.sellCount > 0) {
      return {
        label: isCongress ? "Ventas Políticas" : "Toma de Beneficios",
        color: "text-amber-300",
        icon: <TrendingDown className="w-3.5 h-3.5 text-amber-400 inline" />,
      };
    }
    return { label: "Sin Movimientos", color: "text-zinc-400", icon: null };
  }, [summary, isCongress]);

  // Función reutilizable para renderizar el gráfico con control de interacción
  const renderChart = (heightClass: string) => (
    <div
      className={`${heightClass} w-full min-w-0 relative`}
      onMouseEnter={() => setIsInteracting(true)}
      onMouseLeave={() => setIsInteracting(false)}
      onTouchStart={() => setIsInteracting(true)}
      onTouchEnd={() => setIsInteracting(false)}
      onTouchCancel={() => setIsInteracting(false)}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={timeline}
          margin={{ top: 10, right: 10, bottom: 6, left: -12 }}
          onMouseMove={(e) => {
            if (e && e.isTooltipActive) setIsInteracting(true);
          }}
          onMouseLeave={() => setIsInteracting(false)}
        >
          <CartesianGrid stroke="#ffffff" strokeOpacity={0.05} strokeDasharray="3 3" />
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => {
              const parts = d.split("-");
              return `${parts[2]}/${parts[1]}`;
            }}
            minTickGap={28}
            fontSize={9}
            stroke="#71717a"
            tickLine={false}
            axisLine={{ stroke: "#ffffff", strokeOpacity: 0.1 }}
          />
          <YAxis
            domain={["auto", "auto"]}
            fontSize={9}
            stroke="#71717a"
            tickFormatter={(v: number) => `$${v}`}
            tickLine={false}
            axisLine={{ stroke: "#ffffff", strokeOpacity: 0.1 }}
            width={40}
          />
          <Tooltip
            content={<CustomInsiderTooltip isInteracting={isInteracting} isCongress={isCongress} />}
            cursor={
              isInteracting
                ? { stroke: "#ffffff", strokeWidth: 1, strokeDasharray: "3 3", opacity: 0.25 }
                : false
            }
          />

          {/* Curva Principal de Cotización */}
          <Line
            type="monotone"
            dataKey="close"
            name="Precio"
            stroke="#38bdf8"
            strokeWidth={1.8}
            dot={false}
            isAnimationActive={false}
          />

          {/* Puntos de COMPRA (Verdes) */}
          <Line
            type="monotone"
            dataKey="buyPrice"
            name={isCongress ? "Compra Congreso" : "Compra Directivo"}
            stroke="transparent"
            legendType="none"
            isAnimationActive={false}
            dot={{
              r: 5,
              fill: "#10b981",
              stroke: "#064e3b",
              strokeWidth: 2,
            }}
          />

          {/* Puntos de VENTA (Rojos) */}
          <Line
            type="monotone"
            dataKey="sellPrice"
            name={isCongress ? "Venta Congreso" : "Venta Directivo"}
            stroke="transparent"
            legendType="none"
            isAnimationActive={false}
            dot={{
              r: 5,
              fill: "#f43f5e",
              stroke: "#881337",
              strokeWidth: 2,
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );

  return (
    <>
      <section
        className="p-3 sm:p-4 rounded-2xl bg-[#080b11]/90 border border-white/10 space-y-3 font-mono text-xs"
        aria-label="Operaciones de altos cargos e insiders"
      >
        {/* 1. Cabecera Inline */}
        <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-white/[0.06]">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-sky-400 shrink-0">
              {isCongress ? <Landmark className="w-3.5 h-3.5" /> : <Users className="w-3.5 h-3.5" />}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xs sm:text-sm font-semibold text-white">
                  {ticker} · {sourceTitle}
                </h3>
                {/* Leyenda integrada en la cabecera */}
                <div className="hidden sm:flex items-center gap-2 text-[10px] text-zinc-400 pl-1">
                  <span className="flex items-center gap-1 text-sky-400">
                    <span className="w-2.5 h-0.5 bg-sky-400 inline-block rounded" /> Cotización
                  </span>
                  <span className="flex items-center gap-1 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" /> Compras
                  </span>
                  <span className="flex items-center gap-1 text-rose-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400 inline-block" /> Ventas
                  </span>
                </div>
              </div>
              <span className="text-[10px] text-zinc-500 font-sans block">
                {sourceSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Toggle de Origen: Directivos (Form 4) vs Congreso USA (STOCK Act) */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[10px]">
              <button
                onClick={() => setSource("insiders")}
                className={`flex items-center gap-1 px-2 py-0.5 rounded font-bold transition-colors ${
                  source === "insiders"
                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                    : "text-zinc-400 hover:text-zinc-200 border border-transparent"
                }`}
                title="Declaraciones SEC Form 4 de directores y ejecutivos"
              >
                <Users className="w-2.5 h-2.5" />
                <span>Directivos</span>
              </button>
              <button
                onClick={() => setSource("congress")}
                className={`flex items-center gap-1 px-2 py-0.5 rounded font-bold transition-colors ${
                  source === "congress"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    : "text-zinc-400 hover:text-zinc-200 border border-transparent"
                }`}
                title="Declaraciones públicas del Congreso de EE.UU. (STOCK Act)"
              >
                <Landmark className="w-2.5 h-2.5" />
                <span>Congreso USA</span>
              </button>
            </div>

            {/* Selector 6M / 1Y / 2Y */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[10px]">
              {(["6m", "1y", "2y"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-2 py-0.5 rounded font-bold transition-colors ${period === p
                    ? "bg-white/[0.12] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                    }`}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>

            {/* Botón Refrescar */}
            <button
              onClick={() => refetch()}
              disabled={isFetching}
              title="Actualizar datos"
              className="w-6 h-6 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
            >
              <RotateCw className={`w-3 h-3 ${isFetching ? "animate-spin text-sky-400" : ""}`} />
            </button>

            {/* Botón Maximizar a Pantalla Completa (Modal) */}
            <button
              onClick={() => setIsModalOpen(true)}
              title="Abrir gráfico en pantalla completa"
              className="px-2 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-300 hover:text-white flex items-center gap-1 transition-colors"
            >
              <Maximize2 className="w-3 h-3" />
              <span className="text-[10px] font-bold hidden sm:inline">Ampliar</span>
            </button>
          </div>
        </div>

        {isPending && (
          <div className="h-48 flex items-center justify-center text-zinc-400">
            <RotateCw className="w-4 h-4 animate-spin mr-2 text-sky-400" />
            <span className="text-[11px]">
              {isCongress
                ? "Consultando declaraciones del Congreso (STOCK Act)…"
                : "Consultando declaraciones SEC Form 4 de directivos…"}
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 space-y-1.5">
            <p className="text-[11px]">{error.message}</p>
            <button onClick={() => refetch()} className="underline text-[10px]">
              Reintentar
            </button>
          </div>
        )}

        {!isPending && !error && timeline.length === 0 && (
          <p className="text-zinc-400 py-4 text-center text-[11px]">
            No hay operaciones registradas para {ticker} en este periodo.
          </p>
        )}

        {!isPending && !error && timeline.length > 0 && (
          <>
            {/* 2. Barra Métrica Horizontal Compacta (Linear Style) */}
            {summary && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3 py-2 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                  <span className="text-zinc-400">{isCongress ? "Compras Congreso:" : "Compras:"}</span>
                  <span className="font-bold text-emerald-400">{formatUsd(summary.totalBoughtUsd)}</span>
                  <span className="text-zinc-500 text-[10px]">({summary.buyCount} tx)</span>
                </div>

                <div className="w-px h-3.5 bg-white/10 hidden sm:block" />

                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-400 inline-block" />
                  <span className="text-zinc-400">{isCongress ? "Ventas Congreso:" : "Ventas:"}</span>
                  <span className="font-bold text-rose-400">{formatUsd(summary.totalSoldUsd)}</span>
                  <span className="text-zinc-500 text-[10px]">({summary.sellCount} tx)</span>
                </div>

                <div className="w-px h-3.5 bg-white/10 hidden sm:block" />

                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400">Neto:</span>
                  <span
                    className={`font-bold ${summary.netFlowUsd > 0
                      ? "text-emerald-400"
                      : summary.netFlowUsd < 0
                        ? "text-rose-400"
                        : "text-zinc-300"
                      }`}
                  >
                    {summary.netFlowUsd > 0 ? "+" : ""}
                    {formatUsd(summary.netFlowUsd)}
                  </span>
                </div>

                <div className="w-px h-3.5 bg-white/10 hidden sm:block" />

                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400">Diagnóstico:</span>
                  <span className={`font-bold flex items-center gap-1 ${diagnosis.color}`}>
                    {diagnosis.icon}
                    {diagnosis.label}
                  </span>
                </div>
              </div>
            )}

            {/* 3. Leyenda Móvil (sólo visible si pantalla pequeña) */}
            <div className="flex sm:hidden items-center justify-between text-[10px] text-zinc-400 px-1">
              <span className="flex items-center gap-1 text-sky-300">
                <span className="w-2 h-0.5 bg-sky-400 inline-block" /> Cotización
              </span>
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" /> Compras
              </span>
              <span className="flex items-center gap-1 text-rose-400">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" /> Ventas
              </span>
            </div>

            {/* 4. Gráfico Inline */}
            <div className="pt-1">{renderChart("h-56 sm:h-64")}</div>

            {/* 5. Tabla Desplegable con el Historial de Transacciones Inline */}
            {transactions.length > 0 && (
              <div className="pt-1">
                <button
                  onClick={() => setShowTable(!showTable)}
                  className="w-full flex items-center justify-between p-2 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.06] text-zinc-300 transition-colors"
                >
                  <span className="font-bold text-[11px]">
                    {showTable ? "Ocultar" : "Ver"} transacciones de {isCongress ? "congresistas" : "directivos"} ({transactions.length})
                  </span>
                  {showTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {showTable && (
                  <div className="mt-2 overflow-x-auto rounded-xl border border-white/[0.06] max-h-60 overflow-y-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-white/[0.04] text-zinc-400 border-b border-white/[0.06] sticky top-0">
                        <tr>
                          <th className="py-2 px-3">Fecha</th>
                          <th className="py-2 px-3">{isCongress ? "Congresista / Senador" : "Directivo"}</th>
                          <th className="py-2 px-3">{isCongress ? "Cámara / Rango" : "Cargo"}</th>
                          <th className="py-2 px-3">Tipo</th>
                          <th className="py-2 px-3 text-right">Títulos</th>
                          <th className="py-2 px-3 text-right">Precio</th>
                          <th className="py-2 px-3 text-right">Valor Estimado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04]">
                        {transactions.map((tx, idx) => {
                          const isBuy = tx.type === "buy";
                          const isSell = tx.type === "sell";
                          const badgeColor = isBuy
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : isSell
                              ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                              : "bg-zinc-500/10 text-zinc-400 border-zinc-500/20";

                          const typeLabel = isBuy
                            ? "COMPRA"
                            : isSell
                              ? "VENTA"
                              : tx.type === "grant"
                                ? "ADJUDICACIÓN"
                                : tx.type.toUpperCase();

                          return (
                            <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                              <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">{tx.date}</td>
                              <td className="py-2 px-3 text-white font-bold whitespace-nowrap">{tx.insider}</td>
                              <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">{tx.position}</td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${badgeColor}`}>
                                  {typeLabel}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-right text-zinc-300 whitespace-nowrap">
                                {tx.shares ? tx.shares.toLocaleString("en-US") : "—"}
                              </td>
                              <td className="py-2 px-3 text-right text-zinc-300 whitespace-nowrap">
                                {tx.price ? `$${tx.price.toFixed(2)}` : "—"}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-bold whitespace-nowrap ${isBuy ? "text-emerald-400" : isSell ? "text-rose-400" : "text-zinc-300"
                                  }`}
                              >
                                {tx.value ? formatUsd(tx.value) : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* 6. MODAL A PANTALLA COMPLETA RESPONSIVO */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-150 overflow-y-auto"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="w-full max-w-5xl my-auto bg-[#080b11] border border-white/10 rounded-2xl flex flex-col p-3.5 sm:p-5 shadow-2xl overflow-y-auto max-h-[92vh] font-mono text-xs text-zinc-100 space-y-3 sm:space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabecera del Modal */}
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.08] shrink-0">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm sm:text-base font-bold text-white tracking-tight">
                    {ticker} · {sourceTitle}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] bg-sky-500/10 border border-sky-500/25 text-sky-300 font-bold hidden sm:inline-block">
                    PANTALLA COMPLETA
                  </span>
                </div>
                <p className="text-[10px] sm:text-[11px] text-zinc-400 font-sans line-clamp-1">
                  {sourceSubtitle}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Toggle de Origen en el Modal */}
                <div className="inline-flex p-0.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[10px]">
                  <button
                    onClick={() => setSource("insiders")}
                    className={`px-2 py-0.5 rounded font-bold transition-colors ${
                      source === "insiders"
                        ? "bg-sky-500/20 text-sky-300"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Directivos
                  </button>
                  <button
                    onClick={() => setSource("congress")}
                    className={`px-2 py-0.5 rounded font-bold transition-colors ${
                      source === "congress"
                        ? "bg-amber-500/20 text-amber-300"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Congreso
                  </button>
                </div>

                {/* Selector temporal dentro del modal */}
                <div className="inline-flex p-0.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-[10px] sm:text-xs">
                  {(["6m", "1y", "2y"] as const).map((p) => (
                    <button
                      key={p}
                      onClick={() => setPeriod(p)}
                      className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded font-bold transition-colors ${period === p ? "bg-white/[0.15] text-white" : "text-zinc-400 hover:text-white"
                        }`}
                    >
                      {p.toUpperCase()}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => setIsModalOpen(false)}
                  className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors ml-1"
                  title="Cerrar (Esc)"
                >
                  <X className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>
            </div>

            {/* Tarjetas KPI en el Modal */}
            {summary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0 text-[11px]">
                <div className="p-2 sm:p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
                  <span className="text-[9px] sm:text-[10px] text-zinc-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                    {isCongress ? "Compras Congreso" : "Compras Directivas"}
                  </span>
                  <p className="text-xs sm:text-base font-bold text-emerald-400">{formatUsd(summary.totalBoughtUsd)}</p>
                  <span className="text-[9px] sm:text-[10px] text-zinc-500">{summary.buyCount} transacciones</span>
                </div>

                <div className="p-2 sm:p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
                  <span className="text-[9px] sm:text-[10px] text-zinc-500 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400 inline-block" />
                    {isCongress ? "Ventas Congreso" : "Ventas Directivas"}
                  </span>
                  <p className="text-xs sm:text-base font-bold text-rose-400">{formatUsd(summary.totalSoldUsd)}</p>
                  <span className="text-[9px] sm:text-[10px] text-zinc-500">{summary.sellCount} transacciones</span>
                </div>

                <div className="p-2 sm:p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
                  <span className="text-[9px] sm:text-[10px] text-zinc-500">Flujo Neto</span>
                  <p
                    className={`text-xs sm:text-base font-bold ${summary.netFlowUsd > 0
                      ? "text-emerald-400"
                      : summary.netFlowUsd < 0
                        ? "text-rose-400"
                        : "text-zinc-300"
                      }`}
                  >
                    {summary.netFlowUsd > 0 ? "+" : ""}
                    {formatUsd(summary.netFlowUsd)}
                  </p>
                  <span className="text-[9px] sm:text-[10px] text-zinc-500">Saldo compras - ventas</span>
                </div>

                <div className="p-2 sm:p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
                  <span className="text-[9px] sm:text-[10px] text-zinc-500">Sentimiento</span>
                  <p className={`text-xs sm:text-base font-bold flex items-center gap-1 ${diagnosis.color}`}>
                    {diagnosis.icon}
                    <span>{diagnosis.label}</span>
                  </p>
                  <span className="text-[9px] sm:text-[10px] text-zinc-500">Últimos {period.toUpperCase()}</span>
                </div>
              </div>
            )}

            {/* Leyenda y Gráfico Ampliado */}
            <div className="bg-white/[0.01] border border-white/[0.06] rounded-xl p-3 sm:p-4 shrink-0 space-y-2">
              <div className="flex flex-wrap items-center justify-between text-[10px] sm:text-[11px] text-zinc-400 pb-2 border-b border-white/[0.04] gap-2">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5 text-sky-300">
                    <span className="w-2.5 h-0.5 bg-sky-400 inline-block rounded" /> Cotización
                  </span>
                  <span className="flex items-center gap-1.5 text-emerald-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" /> Compras
                  </span>
                  <span className="flex items-center gap-1.5 text-rose-400">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400 inline-block" /> Ventas
                  </span>
                </div>
                <span className="text-[10px] text-zinc-500 hidden md:inline">
                  {isCongress
                    ? "Pasa el cursor sobre los puntos para ver el político y la declaración"
                    : "Pasa el cursor sobre los puntos para ver detalles del directivo"}
                </span>
              </div>

              <div className="h-60 sm:h-72 md:h-80 w-full pt-1">{renderChart("h-full")}</div>
            </div>

            {/* Tabla Completa de Transacciones con Buscador */}
            <div className="shrink-0 flex flex-col bg-white/[0.01] border border-white/[0.06] rounded-xl overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 bg-white/[0.02] border-b border-white/[0.06] shrink-0 gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-white text-[11px] sm:text-xs">
                    Historial de Operaciones ({filteredModalTransactions.length})
                  </span>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                    placeholder="Filtrar por nombre o cargo..."
                    className="w-full pl-8 pr-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-sky-500/50"
                  />
                </div>
              </div>

              <div className="overflow-x-auto max-h-56 sm:max-h-64 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#0b0e14] text-zinc-400 border-b border-white/[0.06] sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">{isCongress ? "Político / Cámara" : "Directivo"}</th>
                      <th className="py-2 px-3">{isCongress ? "Rango / Declaración" : "Cargo"}</th>
                      <th className="py-2 px-3">Tipo</th>
                      <th className="py-2 px-3 text-right">Títulos</th>
                      <th className="py-2 px-3 text-right">Precio</th>
                      <th className="py-2 px-3 text-right">Valor Estimado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {filteredModalTransactions.map((tx, idx) => {
                      const isBuy = tx.type === "buy";
                      const isSell = tx.type === "sell";
                      const badgeColor = isBuy
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                        : isSell
                          ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                          : "bg-zinc-500/10 text-zinc-400 border-zinc-500/20";

                      const typeLabel = isBuy
                        ? "COMPRA"
                        : isSell
                          ? "VENTA"
                          : tx.type === "grant"
                            ? "ADJUDICACIÓN"
                            : tx.type.toUpperCase();

                      return (
                        <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">{tx.date}</td>
                          <td className="py-2 px-3 text-white font-bold whitespace-nowrap">{tx.insider}</td>
                          <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">{tx.position}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${badgeColor}`}>
                              {typeLabel}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right text-zinc-300 whitespace-nowrap">
                            {tx.shares ? tx.shares.toLocaleString("en-US") : "—"}
                          </td>
                          <td className="py-2 px-3 text-right text-zinc-300 whitespace-nowrap">
                            {tx.price ? `$${tx.price.toFixed(2)}` : "—"}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-bold whitespace-nowrap ${isBuy ? "text-emerald-400" : isSell ? "text-rose-400" : "text-zinc-300"
                              }`}
                          >
                            {tx.value ? formatUsd(tx.value) : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function CustomInsiderTooltip({
  active,
  payload,
  label,
  isInteracting,
  isCongress,
}: {
  active?: boolean;
  payload?: any[];
  label?: string;
  isInteracting?: boolean;
  isCongress?: boolean;
}) {
  if (!active || !isInteracting || !payload || !payload.length) return null;

  const data = payload[0].payload;
  const buys = data.buys || [];
  const sells = data.sells || [];
  const hasTransactions = buys.length > 0 || sells.length > 0;

  return (
    <div className="p-3 rounded-xl bg-[#0b0e14] border border-white/10 shadow-2xl font-mono text-xs max-w-xs space-y-2 select-none">
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 gap-3">
        <span className="text-zinc-400 font-bold">{label}</span>
        <span className="text-sky-300 font-bold">${data.close?.toFixed(2)}</span>
      </div>

      {!hasTransactions && (
        <span className="text-[10px] text-zinc-500 block">
          Sin operaciones {isCongress ? "del Congreso" : "directivas"} en este día
        </span>
      )}

      {buys.length > 0 && (
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
            🟢 Compras {isCongress ? "del Congreso" : "Directivas"} ({buys.length}):
          </span>
          {buys.map((b: any, i: number) => (
            <div key={i} className="text-[10px] text-zinc-200 border-l-2 border-emerald-500 pl-2 py-0.5">
              <span className="font-bold text-white block">{b.insider}</span>
              <span className="text-zinc-400 block">{b.position}</span>
              <span className="text-emerald-300">
                {b.shares ? `${b.shares.toLocaleString()} accs · ` : ""}
                {formatUsd(b.value)}
              </span>
            </div>
          ))}
        </div>
      )}

      {sells.length > 0 && (
        <div className="space-y-1">
          <span className="text-[10px] font-bold text-rose-400 uppercase tracking-wider block">
            🔴 Ventas {isCongress ? "del Congreso" : "Directivas"} ({sells.length}):
          </span>
          {sells.map((s: any, i: number) => (
            <div key={i} className="text-[10px] text-zinc-200 border-l-2 border-rose-500 pl-2 py-0.5">
              <span className="font-bold text-white block">{s.insider}</span>
              <span className="text-zinc-400 block">{s.position}</span>
              <span className="text-rose-300">
                {s.shares ? `${s.shares.toLocaleString()} accs · ` : ""}
                {formatUsd(s.value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
