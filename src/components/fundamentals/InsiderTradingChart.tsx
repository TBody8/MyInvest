"use client";

import { useState, useMemo, useEffect, useId, useRef } from "react";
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
import type {
  InsiderTradingData,
  InsiderTimelinePoint,
  InsiderTransactionItem,
  InsiderAmountRange,
} from "@/lib/insiderTradingServer";
import { formatCompactCurrencyEs, formatDecimalEs, formatPriceEs } from "@/lib/fundamentalFormat";

interface InsiderTradingChartProps {
  ticker: string;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:ring-offset-1 focus-visible:ring-offset-[#080b11]";

const formatMoney = (val: number | null, currency: string | null) => {
  if (val == null || !Number.isFinite(val)) return "N/D";
  if (currency) return formatCompactCurrencyEs(val, currency, 1);
  return `${formatDecimalEs(val, 2)} (moneda no verificada)`;
};

const formatRange = (range?: InsiderAmountRange) => {
  if (!range || range.min == null) return "No determinable";
  const minText = formatCompactCurrencyEs(range.min, "USD", 1);
  const maxText =
    range.max == null ? "sin límite declarado" : formatCompactCurrencyEs(range.max, "USD", 1);
  return `${minText} – ${maxText}`;
};

const formatDeclaredRange = (tx: InsiderTransactionItem) =>
  tx.amountLow == null
    ? "Rango no informado"
    : `${formatCompactCurrencyEs(tx.amountLow, "USD", 1)} – ${
        tx.amountHigh == null
          ? "sin límite declarado"
          : formatCompactCurrencyEs(tx.amountHigh, "USD", 1)
      }`;

const congressAction = (tx: InsiderTransactionItem) => {
  const action =
    tx.declaredAction === "purchase"
      ? "Compra declarada"
      : tx.declaredAction === "sale"
        ? tx.partialSale
          ? "Venta parcial declarada"
          : "Venta declarada"
        : "Cambio declarado";
  return tx.instrumentType === "stock"
    ? action
    : `${action} · ${tx.instrumentType === "option" ? "Opción" : "Activo sin tipo confirmado"}`;
};

const ownerLabel = (owner?: string) =>
  ({
    self: "Congresista",
    spouse: "Cónyuge",
    joint: "Cuenta conjunta",
    dependent_child: "Hijo/a dependiente",
    not_indicated: "No indicado",
  })[owner ?? "not_indicated"] ??
  owner ??
  "No indicado";

function transactionTypeBadge(tx: InsiderTransactionItem, isCongress: boolean) {
  const isBuy = tx.type === "buy";
  const isSell = tx.type === "sell";
  const color = isBuy
    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
    : isSell
      ? "bg-rose-500/10 text-rose-300 border-rose-500/25"
      : "bg-zinc-500/10 text-zinc-300 border-zinc-500/25";
  const label = isCongress
    ? congressAction(tx)
    : isBuy
      ? "Compra"
      : isSell
        ? "Venta"
        : tx.type === "grant"
          ? "Adjudicación"
          : tx.type;
  return { color, label, isBuy, isSell };
}

/** Complementary halves share the SAME chart coordinate on mixed days. */
function InsiderEventDot({
  cx,
  cy,
  payload,
  type,
  onSelect,
}: {
  cx?: number;
  cy?: number;
  payload?: InsiderTimelinePoint;
  type: "buy" | "sell";
  onSelect?: (point: InsiderTimelinePoint) => void;
}) {
  if (cx == null || cy == null || !payload || !(type === "buy" ? payload.hasBuy : payload.hasSell)) {
    return <g />;
  }
  const mixed = payload.hasBuy && payload.hasSell;
  const r = mixed ? 6 : 5;
  const fill = type === "buy" ? "#10b981" : "#f43f5e";
  return (
    <g
      data-insider-event={type}
      role="img"
      aria-label={`${type === "buy" ? "Compras" : "Ventas"}: ${type === "buy" ? payload.buyCount : payload.sellCount}`}
      style={{ cursor: onSelect ? "pointer" : "default" }}
      onClick={(e) => {
        if (!onSelect) return;
        e.stopPropagation();
        onSelect(payload);
      }}
    >
      {mixed ? (
        <path
          d={
            type === "buy"
              ? `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy} Z`
              : `M ${cx + r} ${cy} A ${r} ${r} 0 0 1 ${cx - r} ${cy} Z`
          }
          fill={fill}
          stroke="#080b11"
          strokeWidth={1}
        />
      ) : (
        <circle cx={cx} cy={cy} r={r} fill={fill} stroke="#080b11" strokeWidth={1.5} />
      )}
    </g>
  );
}

function InsiderTransactionsTable({
  transactions,
  isCongress,
  formatUsd,
  formatSharePrice,
  maxHeightClass = "max-h-60",
}: {
  transactions: InsiderTransactionItem[];
  isCongress: boolean;
  formatUsd: (value: number | null) => string;
  formatSharePrice: (value: number | null) => string;
  maxHeightClass?: string;
}) {
  if (!transactions.length) {
    return (
      <p className="py-4 text-center text-xs text-zinc-400">
        No hay operaciones que coincidan con el filtro.
      </p>
    );
  }

  return (
    <div className={`overflow-x-auto overflow-y-auto border-y border-white/[0.07] ${maxHeightClass}`}>
      <table className="w-full text-left text-xs font-sans">
        <thead className="bg-[#0b101b] text-zinc-400 border-b border-white/[0.07] sticky top-0 z-10">
          <tr>
            <th className="py-2 pr-3 font-medium">
              {isCongress ? "Operación / Publicación" : "Fecha"}
            </th>
            <th className="py-2 px-3 font-medium">
              {isCongress ? "Congresista / Senador" : "Directivo"}
            </th>
            <th className="py-2 px-3 font-medium">{isCongress ? "Cámara / Titular" : "Cargo"}</th>
            <th className="py-2 px-3 font-medium">Tipo</th>
            {!isCongress && <th className="py-2 px-3 text-right font-medium">Títulos</th>}
            {!isCongress && <th className="py-2 px-3 text-right font-medium">Precio</th>}
            <th className="py-2 pl-3 text-right font-medium">
              {isCongress ? "Rango declarado / Origen" : "Valor estimado"}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.06]">
          {transactions.map((tx, idx) => {
            const { color, label, isBuy, isSell } = transactionTypeBadge(tx, isCongress);
            return (
              <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                <td className="py-2 pr-3 text-zinc-300 whitespace-nowrap font-mono tabular-nums text-[11px]">
                  {tx.date}
                  {isCongress && (
                    <span className="block font-sans text-zinc-400">
                      Publicada:{" "}
                      <span className="font-mono tabular-nums">{tx.filingDate ?? "N/D"}</span>
                    </span>
                  )}
                  {tx.chartDate && tx.chartDate !== tx.date && (
                    <span className="block font-sans text-zinc-400">
                      En curva: <span className="font-mono tabular-nums">{tx.chartDate}</span>
                    </span>
                  )}
                </td>
                <td className="py-2 px-3 text-white font-medium whitespace-nowrap">{tx.insider}</td>
                <td className="py-2 px-3 text-zinc-400 whitespace-nowrap">
                  {tx.position}
                  {isCongress && (
                    <span className="block text-[11px] text-zinc-400">
                      Titular: {ownerLabel(tx.owner)}
                    </span>
                  )}
                </td>
                <td className="py-2 px-3 whitespace-nowrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${color}`}
                  >
                    {label}
                  </span>
                </td>
                {!isCongress && (
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                    {tx.shares != null ? tx.shares.toLocaleString("es-ES") : "N/D"}
                  </td>
                )}
                {!isCongress && (
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                    {tx.price != null ? formatSharePrice(tx.price) : "—"}
                  </td>
                )}
                <td
                  className={`py-2 pl-3 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                    isBuy ? "text-emerald-400" : isSell ? "text-rose-400" : "text-zinc-300"
                  }`}
                >
                  {isCongress ? (
                    <div className="space-y-0.5">
                      <span className="block">{formatDeclaredRange(tx)}</span>
                      {tx.sourceUrl && (
                        <a
                          href={tx.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-block font-sans text-[11px] underline text-sky-300 hover:text-sky-200 rounded ${focusRing}`}
                        >
                          Declaración oficial ↗
                        </a>
                      )}
                    </div>
                  ) : tx.value != null ? (
                    formatUsd(tx.value)
                  ) : (
                    "N/D"
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SelectedPointDetail({
  point,
  isCongress,
  currency,
  transactionCurrency,
  onClose,
}: {
  point: InsiderTimelinePoint;
  isCongress: boolean;
  currency: string | null;
  transactionCurrency: string | null;
  onClose: () => void;
}) {
  const buys = point.buys || [];
  const sells = point.sells || [];
  const hasEvents = buys.length > 0 || sells.length > 0;

  return (
    <div
      className="rounded-xl border border-white/[0.08] bg-[#0e131f]/70 p-3 space-y-2.5 text-xs font-sans"
      aria-label={`Detalle de operaciones del ${point.date}`}
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono tabular-nums font-medium text-zinc-200">{point.date}</span>
          <span className="text-zinc-400">·</span>
          <span className="font-mono tabular-nums text-sky-300 font-medium">
            {formatPriceEs(point.close, currency)}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar detalle de fecha seleccionada"
          className={`w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors ${focusRing}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {!hasEvents && (
        <p className="text-[11px] text-zinc-400">
          Sin compras ni ventas registradas en esta sesión.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {buys.length > 0 && (
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Compra ({buys.length})
            </span>
            <div className="space-y-2">
              {buys.map((b, i) => (
                <div key={i} className="border-l-2 border-emerald-500/60 pl-2.5 space-y-0.5">
                  <p className="font-medium text-white">{b.insider}</p>
                  <p className="text-[11px] text-zinc-400">{b.position}</p>
                  <p className="text-[11px] text-zinc-400">
                    {isCongress ? (
                      <>
                        Operación: <span className="font-mono tabular-nums">{b.date}</span> ·
                        Publicada:{" "}
                        <span className="font-mono tabular-nums">{b.filingDate ?? "N/D"}</span>
                      </>
                    ) : (
                      <>
                        Fecha: <span className="font-mono tabular-nums">{b.date}</span>
                      </>
                    )}
                  </p>
                  <p className="font-mono tabular-nums text-[11px] text-emerald-300">
                    {isCongress ? (
                      formatDeclaredRange(b)
                    ) : (
                      <>
                        {b.shares ? `${b.shares.toLocaleString("es-ES")} accs · ` : ""}
                        {formatMoney(b.value, transactionCurrency)}
                      </>
                    )}
                  </p>
                  {isCongress && b.sourceUrl && (
                    <a
                      href={b.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-block text-[11px] underline text-sky-300 hover:text-sky-200 rounded ${focusRing}`}
                    >
                      Declaración oficial ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {sells.length > 0 && (
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
              Venta ({sells.length})
            </span>
            <div className="space-y-2">
              {sells.map((s, i) => (
                <div key={i} className="border-l-2 border-rose-500/60 pl-2.5 space-y-0.5">
                  <p className="font-medium text-white">{s.insider}</p>
                  <p className="text-[11px] text-zinc-400">{s.position}</p>
                  <p className="text-[11px] text-zinc-400">
                    {isCongress ? (
                      <>
                        Operación: <span className="font-mono tabular-nums">{s.date}</span> ·
                        Publicada:{" "}
                        <span className="font-mono tabular-nums">{s.filingDate ?? "N/D"}</span>
                      </>
                    ) : (
                      <>
                        Fecha: <span className="font-mono tabular-nums">{s.date}</span>
                      </>
                    )}
                  </p>
                  <p className="font-mono tabular-nums text-[11px] text-rose-300">
                    {isCongress ? (
                      formatDeclaredRange(s)
                    ) : (
                      <>
                        {s.shares ? `${s.shares.toLocaleString("es-ES")} accs · ` : ""}
                        {formatMoney(s.value, transactionCurrency)}
                      </>
                    )}
                  </p>
                  {isCongress && s.sourceUrl && (
                    <a
                      href={s.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-block text-[11px] underline text-sky-300 hover:text-sky-200 rounded ${focusRing}`}
                    >
                      Declaración oficial ↗
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function InsiderTradingChart({ ticker }: InsiderTradingChartProps) {
  const [period, setPeriod] = useState<"6m" | "1y" | "2y">("1y");
  const [source, setSource] = useState<"insiders" | "congress">("insiders");
  const [showTable, setShowTable] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState("");
  const [isInteracting, setIsInteracting] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<InsiderTimelinePoint | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const modalTitleId = useId();

  useEffect(() => {
    setSelectedPoint(null);
  }, [ticker, period, source]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isModalOpen && !dialog.open) dialog.showModal();
    if (!isModalOpen && dialog.open) dialog.close();
  }, [isModalOpen]);

  const { data, isPending, error, refetch, isFetching } = useQuery<InsiderTradingData>({
    queryKey: ["company-insiders-v4", ticker, period, source],
    queryFn: async () => {
      const res = await fetch(
        `/api/fundamentals/insiders?ticker=${encodeURIComponent(ticker)}&period=${period}&source=${source}`,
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
  const unavailable = data?.coverage?.status === "unavailable";
  const isCongress = source === "congress";
  const formatUsd = (value: number | null) => formatMoney(value, data?.transactionCurrency ?? null);
  const formatSharePrice = (value: number | null) => {
    if (value == null || !Number.isFinite(value)) return "—";
    return data?.transactionCurrency
      ? formatPriceEs(value, data.transactionCurrency, 2)
      : formatDecimalEs(value, 2);
  };
  const coverageNotice = unavailable ? (
    <p role="status" className="text-xs text-zinc-400">
      Fuente no disponible; no equivale a cero operaciones.
    </p>
  ) : null;

  const sourceTitle = isCongress
    ? "Congreso de EE.UU. (STOCK Act)"
    : "Directivos e insiders (Yahoo Finance)";
  const sourceSubtitle = isCongress
    ? "Compras y ventas declaradas por senadores y congresistas de EE.UU."
    : "Registros del proveedor; no verificados directamente contra SEC Form 4";

  const filteredModalTransactions = useMemo(() => {
    if (!modalSearch.trim()) return transactions;
    const q = modalSearch.toLowerCase();
    return transactions.filter(
      (tx) =>
        tx.insider.toLowerCase().includes(q) ||
        tx.position.toLowerCase().includes(q) ||
        tx.type.toLowerCase().includes(q) ||
        tx.text.toLowerCase().includes(q),
    );
  }, [transactions, modalSearch]);

  const diagnosis = useMemo(() => {
    if (!summary) return { label: "Sin datos verificables", color: "text-zinc-400", icon: null };
    if (summary.buyCount > summary.sellCount) {
      return {
        label: "Más compras registradas",
        color: "text-emerald-400",
        icon: <TrendingUp aria-hidden="true" className="w-3.5 h-3.5 text-emerald-400 inline" />,
      };
    }
    if (summary.sellCount > summary.buyCount) {
      return {
        label: "Más ventas registradas",
        color: "text-amber-300",
        icon: <TrendingDown aria-hidden="true" className="w-3.5 h-3.5 text-amber-400 inline" />,
      };
    }
    return {
      label: summary.buyCount
        ? "Igual número de compras y ventas"
        : "Sin compras ni ventas identificadas",
      color: "text-zinc-400",
      icon: null,
    };
  }, [summary]);

  const handleChartClick = (state: { activePayload?: Array<{ payload?: InsiderTimelinePoint }> } | null) => {
    const point = state?.activePayload?.[0]?.payload;
    if (point && (point.hasBuy || point.hasSell)) {
      setSelectedPoint(point);
    }
  };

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
          margin={{ top: 10, right: 12, bottom: 6, left: 0 }}
          onClick={handleChartClick as never}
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
              return parts.length >= 3 ? `${parts[2]}/${parts[1]}` : d;
            }}
            minTickGap={28}
            fontSize={11}
            stroke="#a1a1aa"
            tickLine={false}
            axisLine={{ stroke: "#ffffff", strokeOpacity: 0.1 }}
          />
          <YAxis
            domain={["auto", "auto"]}
            fontSize={11}
            stroke="#a1a1aa"
            tickFormatter={(v: number) =>
              data?.currency ? formatPriceEs(v, data.currency, 0) : formatDecimalEs(v, 0)
            }
            tickLine={false}
            axisLine={{ stroke: "#ffffff", strokeOpacity: 0.1 }}
            width={58}
          />
          <Tooltip
            content={
              <CustomInsiderTooltip
                isInteracting={isInteracting}
                isCongress={isCongress}
                currency={data?.currency ?? null}
                transactionCurrency={data?.transactionCurrency ?? null}
              />
            }
            cursor={
              isInteracting
                ? { stroke: "#ffffff", strokeWidth: 1, strokeDasharray: "3 3", opacity: 0.25 }
                : false
            }
          />

          <Line
            type="monotone"
            dataKey="close"
            name="Precio"
            stroke="#38bdf8"
            strokeWidth={1.8}
            dot={false}
            isAnimationActive={false}
          />

          <Line
            type="monotone"
            dataKey="buyPrice"
            name={isCongress ? "Compra Congreso" : "Compra Directivo"}
            stroke="transparent"
            legendType="none"
            isAnimationActive={false}
            activeDot={false}
            dot={(props) => (
              <InsiderEventDot
                key={`buy-${props.index}`}
                cx={props.cx}
                cy={props.cy}
                payload={props.payload}
                type="buy"
                onSelect={setSelectedPoint}
              />
            )}
          />

          <Line
            type="monotone"
            dataKey="sellPrice"
            name={isCongress ? "Venta Congreso" : "Venta Directivo"}
            stroke="transparent"
            legendType="none"
            isAnimationActive={false}
            activeDot={false}
            dot={(props) => (
              <InsiderEventDot
                key={`sell-${props.index}`}
                cx={props.cx}
                cy={props.cy}
                payload={props.payload}
                type="sell"
                onSelect={setSelectedPoint}
              />
            )}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );

  return (
    <>
      <section className="space-y-4 font-sans text-xs" aria-label="Operaciones de altos cargos e insiders">
        {/* 1. Cabecera */}
        <div className="flex items-start justify-between flex-wrap gap-3 pb-3 border-b border-white/[0.07]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white/[0.04] border border-white/[0.07] flex items-center justify-center text-sky-400 shrink-0">
              {isCongress ? (
                <Landmark aria-hidden="true" className="w-3.5 h-3.5" />
              ) : (
                <Users aria-hidden="true" className="w-3.5 h-3.5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h3 className="text-sm font-semibold text-white">
                  <span className="font-mono tabular-nums text-sky-300">{ticker}</span> ·{" "}
                  {sourceTitle}
                </h3>
                <div className="hidden sm:flex items-center gap-2.5 text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1 text-sky-300">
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
              <p className="text-[11px] text-zinc-400">{sourceSubtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Toggle de Origen */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[11px]">
              <button
                type="button"
                onClick={() => setSource("insiders")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${focusRing} ${
                  source === "insiders"
                    ? "bg-sky-500/20 text-sky-200 border border-sky-500/30"
                    : "text-zinc-400 hover:text-zinc-200 border border-transparent"
                }`}
                title="Registros de insiders de Yahoo Finance; cobertura parcial"
              >
                <Users aria-hidden="true" className="w-3 h-3" />
                <span>Directivos</span>
              </button>
              <button
                type="button"
                onClick={() => setSource("congress")}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${focusRing} ${
                  source === "congress"
                    ? "bg-amber-500/20 text-amber-200 border border-amber-500/30"
                    : "text-zinc-400 hover:text-zinc-200 border border-transparent"
                }`}
                title="Declaraciones públicas del Congreso de EE.UU. (STOCK Act)"
              >
                <Landmark aria-hidden="true" className="w-3 h-3" />
                <span>Congreso USA</span>
              </button>
            </div>

            {/* Selector 6M / 1Y / 2Y */}
            <div className="inline-flex p-0.5 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[11px] font-mono tabular-nums">
              {(["6m", "1y", "2y"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-2 py-1 rounded-md font-medium transition-colors ${focusRing} ${
                    period === p
                      ? "bg-white/[0.12] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {p.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              aria-label="Actualizar datos de insiders"
              title="Actualizar datos"
              className={`w-8 h-8 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-40 transition-colors ${focusRing}`}
            >
              <RotateCw
                aria-hidden="true"
                className={`w-3.5 h-3.5 ${isFetching ? "animate-spin text-sky-400" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              aria-label="Ampliar gráfico de insiders"
              title="Abrir gráfico ampliado"
              className={`px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 text-sky-200 hover:text-white flex items-center gap-1.5 transition-colors ${focusRing}`}
            >
              <Maximize2 aria-hidden="true" className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium hidden sm:inline">Ampliar</span>
            </button>
          </div>
        </div>

        {isPending && (
          <div className="h-44 flex items-center justify-center text-zinc-400" role="status">
            <RotateCw aria-hidden="true" className="w-4 h-4 animate-spin mr-2 text-sky-400" />
            <span className="text-xs">
              {isCongress
                ? "Consultando declaraciones del Congreso (STOCK Act)…"
                : "Consultando registros de insiders de Yahoo Finance…"}
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200 space-y-1.5"
          >
            <p className="text-xs">{error.message}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className={`underline text-[11px] text-amber-100 hover:text-white rounded ${focusRing}`}
            >
              Reintentar
            </button>
          </div>
        )}

        {!isPending && !error && coverageNotice}
        {!isPending && !error && !unavailable && transactions.length === 0 && (
          <p className="text-zinc-400 py-4 text-center text-xs border-y border-white/[0.06]">
            No se han recibido operaciones para <span className="font-mono text-zinc-200">{ticker}</span>{" "}
            en este período dentro de la cobertura del proveedor.
          </p>
        )}

        {!isPending && !error && !unavailable && (
          <>
            {/* 2. Barra Métrica Horizontal Plana */}
            {summary && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 border-b border-white/[0.06] text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block shrink-0" />
                  <span className="text-zinc-400">{isCongress ? "Compras Congreso:" : "Compras:"}</span>
                  <span className="font-mono tabular-nums font-semibold text-emerald-400">
                    {isCongress ? formatRange(summary.boughtRange) : formatUsd(summary.totalBoughtUsd)}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400 text-[11px]">
                    ({summary.buyCount})
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-400 inline-block shrink-0" />
                  <span className="text-zinc-400">{isCongress ? "Ventas Congreso:" : "Ventas:"}</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-400">
                    {isCongress ? formatRange(summary.soldRange) : formatUsd(summary.totalSoldUsd)}
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400 text-[11px]">
                    ({summary.sellCount})
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400">{isCongress ? "Neto posible:" : "Neto:"}</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      (summary.netFlowUsd ?? 0) > 0
                        ? "text-emerald-400"
                        : (summary.netFlowUsd ?? 0) < 0
                          ? "text-rose-400"
                          : "text-zinc-200"
                    }`}
                  >
                    {isCongress ? (
                      formatRange(summary.netRange)
                    ) : (
                      <>
                        {summary.netFlowUsd != null && summary.netFlowUsd > 0 ? "+" : ""}
                        {formatUsd(summary.netFlowUsd)}
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400">Recuento:</span>
                  <span className={`font-medium inline-flex items-center gap-1 ${diagnosis.color}`}>
                    {diagnosis.icon}
                    {diagnosis.label}
                  </span>
                </div>
              </div>
            )}

            {/* 3. Leyenda Móvil */}
            <div className="flex sm:hidden items-center justify-between text-[11px] text-zinc-400">
              <span className="flex items-center gap-1 text-sky-300">
                <span className="w-2 h-0.5 bg-sky-400 inline-block" /> Cotización
              </span>
              <span className="flex items-center gap-1 text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" /> Compras
              </span>
              <span className="flex items-center gap-1 text-rose-400">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-400 inline-block" /> Ventas
              </span>
            </div>

            {/* 4. Gráfico Inline */}
            {timeline.length > 0 ? (
              <div className="pt-1 space-y-3">
                {renderChart("h-56 sm:h-64")}
                {selectedPoint && (
                  <SelectedPointDetail
                    point={selectedPoint}
                    isCongress={isCongress}
                    currency={data?.currency ?? null}
                    transactionCurrency={data?.transactionCurrency ?? null}
                    onClose={() => setSelectedPoint(null)}
                  />
                )}
              </div>
            ) : (
              <p className="py-3 text-xs text-zinc-400">
                Cotización no disponible: las declaraciones permanecen en el historial inferior.
              </p>
            )}

            {/* 5. Tabla Desplegable Inline (compartida con el modal) */}
            {transactions.length > 0 && (
              <div className="pt-1 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowTable(!showTable)}
                  aria-expanded={showTable}
                  className={`w-full flex items-center justify-between py-2.5 px-3 rounded-lg bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.07] text-zinc-200 transition-colors ${focusRing}`}
                >
                  <span className="font-medium text-xs">
                    {showTable ? "Ocultar" : "Ver"} transacciones de{" "}
                    {isCongress ? "congresistas" : "directivos"} (
                    <span className="font-mono tabular-nums">{transactions.length}</span>)
                  </span>
                  {showTable ? (
                    <ChevronUp aria-hidden="true" className="w-4 h-4 text-zinc-400" />
                  ) : (
                    <ChevronDown aria-hidden="true" className="w-4 h-4 text-zinc-400" />
                  )}
                </button>

                {showTable && (
                  <InsiderTransactionsTable
                    transactions={transactions}
                    isCongress={isCongress}
                    formatUsd={formatUsd}
                    formatSharePrice={formatSharePrice}
                    maxHeightClass="max-h-60"
                  />
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* 6. Modal accesible con <dialog> nativo */}
      <dialog
        ref={dialogRef}
        aria-labelledby={modalTitleId}
        onCancel={() => setIsModalOpen(false)}
        onClose={() => setIsModalOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setIsModalOpen(false);
        }}
        className="m-auto w-[min(96vw,64rem)] max-h-[92vh] rounded-2xl border border-white/[0.1] bg-[#080b11] text-zinc-100 p-0 shadow-2xl backdrop:bg-black/80 font-sans"
      >
        <div className="flex flex-col max-h-[92vh] overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {/* Cabecera del Modal */}
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.07] shrink-0">
            <div className="space-y-0.5 min-w-0 flex-1">
              <h2 id={modalTitleId} className="text-sm sm:text-base font-semibold text-white">
                <span className="font-mono tabular-nums text-sky-300">{ticker}</span> · {sourceTitle}
              </h2>
              <p className="text-[11px] text-zinc-400">{sourceSubtitle}</p>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px]">
                <button
                  type="button"
                  onClick={() => setSource("insiders")}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${focusRing} ${
                    source === "insiders"
                      ? "bg-sky-500/20 text-sky-200"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Directivos
                </button>
                <button
                  type="button"
                  onClick={() => setSource("congress")}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${focusRing} ${
                    source === "congress"
                      ? "bg-amber-500/20 text-amber-200"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  Congreso
                </button>
              </div>

              <div className="inline-flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono tabular-nums">
                {(["6m", "1y", "2y"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${focusRing} ${
                      period === p ? "bg-white/[0.15] text-white" : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Cerrar ventana ampliada"
                title="Cerrar (Esc)"
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors ${focusRing}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {isPending && (
            <p role="status" className="text-xs text-zinc-400 py-4">
              Consultando registros del proveedor…
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-amber-300">
              {error.message}
            </p>
          )}
          {!isPending && !error && coverageNotice}

          {!isPending && !error && !unavailable && (
            <>
              {/* Banda KPI en el Modal */}
              {summary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] border-y border-white/[0.07] shrink-0">
                  <div className="py-2.5 px-2 sm:px-3 space-y-0.5">
                    <span className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block" />
                      {isCongress ? "Compras Congreso" : "Compras directivos"}
                    </span>
                    <p className="font-mono tabular-nums text-sm sm:text-base font-semibold text-emerald-400">
                      {isCongress ? formatRange(summary.boughtRange) : formatUsd(summary.totalBoughtUsd)}
                    </p>
                    <span className="text-[11px] text-zinc-400">
                      <span className="font-mono tabular-nums">{summary.buyCount}</span> operaciones
                    </span>
                  </div>

                  <div className="py-2.5 px-2 sm:px-3 space-y-0.5">
                    <span className="text-[11px] text-zinc-400 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400 inline-block" />
                      {isCongress ? "Ventas Congreso" : "Ventas directivos"}
                    </span>
                    <p className="font-mono tabular-nums text-sm sm:text-base font-semibold text-rose-400">
                      {isCongress ? formatRange(summary.soldRange) : formatUsd(summary.totalSoldUsd)}
                    </p>
                    <span className="text-[11px] text-zinc-400">
                      <span className="font-mono tabular-nums">{summary.sellCount}</span> operaciones
                    </span>
                  </div>

                  <div className="py-2.5 px-2 sm:px-3 space-y-0.5">
                    <span className="text-[11px] text-zinc-400 block">
                      {isCongress ? "Neto posible" : "Flujo neto"}
                    </span>
                    <p
                      className={`font-mono tabular-nums text-sm sm:text-base font-semibold ${
                        (summary.netFlowUsd ?? 0) > 0
                          ? "text-emerald-400"
                          : (summary.netFlowUsd ?? 0) < 0
                            ? "text-rose-400"
                            : "text-zinc-200"
                      }`}
                    >
                      {isCongress ? (
                        formatRange(summary.netRange)
                      ) : (
                        <>
                          {summary.netFlowUsd != null && summary.netFlowUsd > 0 ? "+" : ""}
                          {formatUsd(summary.netFlowUsd)}
                        </>
                      )}
                    </p>
                    <span className="text-[11px] text-zinc-400">
                      {isCongress ? "Calculado sobre rangos" : "Saldo compras menos ventas"}
                    </span>
                  </div>

                  <div className="py-2.5 px-2 sm:px-3 space-y-0.5">
                    <span className="text-[11px] text-zinc-400 block">Recuento</span>
                    <p className={`text-xs sm:text-sm font-semibold flex items-center gap-1 ${diagnosis.color}`}>
                      {diagnosis.icon}
                      <span>{diagnosis.label}</span>
                    </p>
                    <span className="text-[11px] text-zinc-400">
                      Últimos <span className="font-mono">{period.toUpperCase()}</span>
                    </span>
                  </div>
                </div>
              )}

              {/* Gráfico Ampliado */}
              <div className="space-y-3 shrink-0">
                <div className="flex flex-wrap items-center justify-between text-[11px] text-zinc-400 gap-2">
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
                  <span className="text-[11px] text-zinc-400">
                    Pulsa un punto para fijar el detalle y sus enlaces abajo
                  </span>
                </div>

                {timeline.length > 0 ? (
                  <>
                    <div className="h-64 sm:h-72 md:h-80 w-full">{renderChart("h-full")}</div>
                    {selectedPoint && (
                      <SelectedPointDetail
                        point={selectedPoint}
                        isCongress={isCongress}
                        currency={data?.currency ?? null}
                        transactionCurrency={data?.transactionCurrency ?? null}
                        onClose={() => setSelectedPoint(null)}
                      />
                    )}
                  </>
                ) : (
                  <p className="text-zinc-400">
                    Cotización no disponible; consulta las declaraciones más abajo.
                  </p>
                )}
              </div>

              {/* Tabla Completa con Buscador (mismo subcomponente compartido) */}
              <div className="shrink-0 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-semibold text-white text-xs">
                    Historial de operaciones (
                    <span className="font-mono tabular-nums">{filteredModalTransactions.length}</span>)
                  </h3>
                  <div className="relative w-full sm:w-64">
                    <Search
                      aria-hidden="true"
                      className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                    />
                    <input
                      type="text"
                      value={modalSearch}
                      onChange={(e) => setModalSearch(e.target.value)}
                      placeholder="Filtrar por nombre o cargo…"
                      aria-label="Filtrar operaciones por nombre o cargo"
                      className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.1] text-xs text-white placeholder:text-zinc-500 ${focusRing}`}
                    />
                  </div>
                </div>

                <InsiderTransactionsTable
                  transactions={filteredModalTransactions}
                  isCongress={isCongress}
                  formatUsd={formatUsd}
                    formatSharePrice={formatSharePrice}
                  maxHeightClass="max-h-64"
                />
              </div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

function CustomInsiderTooltip({
  active,
  payload,
  label,
  isInteracting,
  isCongress,
  currency,
  transactionCurrency,
}: {
  active?: boolean;
  payload?: Array<{ payload: InsiderTimelinePoint }>;
  label?: string;
  isInteracting?: boolean;
  isCongress?: boolean;
  currency: string | null;
  transactionCurrency: string | null;
}) {
  if (!active || !isInteracting || !payload || !payload.length) return null;

  const data = payload[0].payload;
  const buys = data.buys || [];
  const sells = data.sells || [];
  const hasTransactions = buys.length > 0 || sells.length > 0;

  return (
    <div className="p-3 rounded-xl bg-[#0b101b] border border-white/[0.1] shadow-2xl font-sans text-xs max-w-xs space-y-2 select-none">
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5 gap-3">
        <span className="font-mono tabular-nums text-zinc-300 font-medium">{label}</span>
        <span className="font-mono tabular-nums text-sky-300 font-semibold">
          {formatPriceEs(data.close, currency)}
        </span>
      </div>

      {!hasTransactions && (
        <span className="text-[11px] text-zinc-400 block">
          Sin compras ni ventas recibidas del proveedor en esta sesión
        </span>
      )}

      {buys.length > 0 && (
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Compra ({buys.length})
          </span>
          {buys.map((b, i) => (
            <div key={i} className="text-[11px] text-zinc-200 border-l-2 border-emerald-500/60 pl-2 py-0.5">
              <span className="font-medium text-white block">{b.insider}</span>
              <span className="text-zinc-400 block">{b.position}</span>
              <span className="text-zinc-400 block">
                {isCongress ? (
                  <>
                    Operación: <span className="font-mono tabular-nums">{b.date}</span> ·
                    Publicada: <span className="font-mono tabular-nums">{b.filingDate ?? "N/D"}</span>
                  </>
                ) : (
                  <>
                    Fecha: <span className="font-mono tabular-nums">{b.date}</span>
                  </>
                )}
              </span>
              <span className="font-mono tabular-nums text-emerald-300 block">
                {isCongress ? (
                  formatDeclaredRange(b)
                ) : (
                  <>
                    {b.shares ? `${b.shares.toLocaleString("es-ES")} accs · ` : ""}
                    {formatMoney(b.value, transactionCurrency)}
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {sells.length > 0 && (
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            Venta ({sells.length})
          </span>
          {sells.map((s, i) => (
            <div key={i} className="text-[11px] text-zinc-200 border-l-2 border-rose-500/60 pl-2 py-0.5">
              <span className="font-medium text-white block">{s.insider}</span>
              <span className="text-zinc-400 block">{s.position}</span>
              <span className="text-zinc-400 block">
                {isCongress ? (
                  <>
                    Operación: <span className="font-mono tabular-nums">{s.date}</span> ·
                    Publicada: <span className="font-mono tabular-nums">{s.filingDate ?? "N/D"}</span>
                  </>
                ) : (
                  <>
                    Fecha: <span className="font-mono tabular-nums">{s.date}</span>
                  </>
                )}
              </span>
              <span className="font-mono tabular-nums text-rose-300 block">
                {isCongress ? (
                  formatDeclaredRange(s)
                ) : (
                  <>
                    {s.shares ? `${s.shares.toLocaleString("es-ES")} accs · ` : ""}
                    {formatMoney(s.value, transactionCurrency)}
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {hasTransactions && (
        <p className="text-[11px] text-zinc-400 pt-1 border-t border-white/[0.06]">
          Pulsa el punto para fijar el detalle abajo
        </p>
      )}
    </div>
  );
}
