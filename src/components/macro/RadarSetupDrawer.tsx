"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import {
  X,
  BarChart3,
  Star,
  AlertTriangle,
  Calculator,
  Calendar,
  TrendingUp,
  TrendingDown,
  Send,
  Loader2,
  Check,
  ExternalLink,
} from "lucide-react";
import { getTrading212InstrumentUrl } from "@/lib/trading212Links";
import InteractiveTradingViewChart, {
  DEFAULT_CHART_INDICATORS,
  type CandleData,
} from "@/components/dashboard/InteractiveTradingViewChart";
import type { ScreenerItem } from "@/lib/opportunityScreener";
import { formatDecimalEs, formatPercentEs } from "@/lib/fundamentalFormat";
import { useLiveAssetQuote } from "@/lib/useLiveAssetQuote";

interface RadarSetupDrawerProps {
  item: ScreenerItem | null;
  isWatchlisted: boolean;
  onToggleWatchlist: (ticker: string) => void;
  onClose: () => void;
  onOpenFundamentals?: (ticker: string) => void;
}

const CALC_STORAGE_KEY = "radar-risk-calc-v1";

function loadCalcDefaults(): { capital: string; riskPct: string } {
  if (typeof window === "undefined") return { capital: "1000", riskPct: "1.5" };
  try {
    const raw = localStorage.getItem(CALC_STORAGE_KEY);
    if (!raw) return { capital: "1000", riskPct: "1.5" };
    const parsed = JSON.parse(raw);
    return {
      capital: typeof parsed.capital === "string" && parsed.capital ? parsed.capital : "1000",
      riskPct: typeof parsed.riskPct === "string" && parsed.riskPct ? parsed.riskPct : "1.5",
    };
  } catch {
    return { capital: "1000", riskPct: "1.5" };
  }
}

export default function RadarSetupDrawer({
  item,
  isWatchlisted,
  onToggleWatchlist,
  onClose,
  onOpenFundamentals,
}: RadarSetupDrawerProps) {
  const [timeframe, setTimeframe] = useState<"15M" | "1M" | "1Y" | "ALL">("1Y");
  const [chartMode, setChartMode] = useState<"candles" | "line">("candles");
  const [showPivotLevels, setShowPivotLevels] = useState<boolean>(true);
  const [showTrendlines, setShowTrendlines] = useState<boolean>(true);
  const [tgState, setTgState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [tgMessage, setTgMessage] = useState<string>("");

  const [capital, setCapital] = useState<string>("1000");
  const [riskPct, setRiskPct] = useState<string>("1.5");
  const [capitalCurrency, setCapitalCurrency] = useState<"EUR" | "USD">("EUR");
  const [calcHydrated, setCalcHydrated] = useState<boolean>(false);
  const [entryPrice, setEntryPrice] = useState<string>("");
  const [stopLoss, setStopLoss] = useState<string>("");
  const [takeProfit, setTakeProfit] = useState<string>("");
  const [entryPreset, setEntryPreset] = useState<"market" | "sma50" | "breakout" | "custom">("market");

  // Hydrate persisted calculator defaults after mount (avoids SSR/client mismatch)
  useEffect(() => {
    const saved = loadCalcDefaults();
    setCapital(saved.capital);
    setRiskPct(saved.riskPct);
    try {
      const raw = localStorage.getItem(CALC_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.capitalCurrency === "USD" || parsed.capitalCurrency === "EUR") {
          setCapitalCurrency(parsed.capitalCurrency);
        }
      }
    } catch {
      // ignore
    }
    setCalcHydrated(true);
  }, []);

  const applyEntryPreset = (
    targetItem: ScreenerItem,
    mode: "market" | "sma50" | "breakout",
    overridePrice?: number | null
  ) => {
    const basePrice = overridePrice ?? targetItem.price ?? 0;
    const atr = targetItem.atr14 != null && targetItem.atr14 > 0 ? targetItem.atr14 : null;
    let entry = basePrice;
    let stop = Number((basePrice * 0.94).toFixed(2));

    if (mode === "sma50" && targetItem.sma50 != null) {
      entry = targetItem.sma50;
      const raw = atr ? entry - atr * 1.1 : entry * 0.97;
      stop = Number(Math.min(entry * 0.985, Math.max(entry * 0.88, raw)).toFixed(2));
    } else if (mode === "breakout" && targetItem.high52w != null) {
      entry = targetItem.high52w;
      const raw = atr
        ? entry - atr * 1.5
        : targetItem.sma50 != null &&
            targetItem.sma50 < entry * 0.98 &&
            targetItem.sma50 > entry * 0.88
          ? targetItem.sma50 * 0.99
          : entry * 0.95;
      stop = Number(Math.min(entry * 0.985, Math.max(entry * 0.86, raw)).toFixed(2));
    } else if (atr) {
      // Stop Loss ajustado a volatilidad real: 1.5x ATR (clamped 1.5%-12% bajo entrada)
      const atrStop = entry - atr * 1.5;
      const smaStop =
        targetItem.sma50 != null && targetItem.sma50 < entry * 0.99
          ? targetItem.sma50 - atr * 0.4
          : atrStop;
      const rawStop = Math.min(atrStop, smaStop);
      stop = Number(Math.min(entry * 0.985, Math.max(entry * 0.88, rawStop)).toFixed(2));
    } else {
      const raw =
        targetItem.sma50 != null &&
        targetItem.sma50 < entry * 0.99 &&
        targetItem.sma50 > entry * 0.85
          ? targetItem.sma50 * 0.985
          : entry * 0.94;
      stop = Number(Math.min(entry * 0.985, raw).toFixed(2));
    }

    const riskPerShare = Math.max(entry - stop, entry * 0.015);
    const target = Number((entry + riskPerShare * 2).toFixed(2));
    setEntryPreset(mode);
    setEntryPrice(String(Number(entry.toFixed(2))));
    setStopLoss(String(stop));
    setTakeProfit(String(target));
  };

  // Pre-fill smart entry / stop / 2R target when selecting a stock
  useEffect(() => {
    if (!item || item.price == null) return;
    applyEntryPreset(item, "market");
    setTgState("idle");
    setTgMessage("");
  }, [item]);

  const handleSendTelegram = async () => {
    if (!item || tgState === "sending") return;
    setTgState("sending");
    setTgMessage("");
    try {
      const res = await fetch("/api/macro/telegram-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: item.ticker }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "No se pudo enviar a Telegram");
      }
      setTgState("sent");
      setTgMessage(`Informe de ${item.ticker} enviado a Telegram`);
    } catch (err) {
      setTgState("error");
      setTgMessage(err instanceof Error ? err.message : "Error enviando a Telegram");
    }
  };

  // Persist user's preferred capital, currency and % risk
  useEffect(() => {
    if (!calcHydrated || typeof window === "undefined") return;
    try {
      localStorage.setItem(
        CALC_STORAGE_KEY,
        JSON.stringify({ capital, riskPct, capitalCurrency })
      );
    } catch {
      // ignore storage errors
    }
  }, [capital, riskPct, capitalCurrency, calcHydrated]);

  // Lock body scroll & Escape close while drawer is open
  useEffect(() => {
    if (!item) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [item, onClose]);

  const { data: assetDetails, isPending: isLoadingChart } = useQuery<{
    candles?: CandleData[];
    currency?: string;
    eurPerUnit?: number;
    liveFxRate?: number;
    currentPrice?: number;
    name?: string;
    stats?: { name?: string };
  }>({
    queryKey: ["radar-asset-candles", item?.ticker, timeframe],
    enabled: !!item?.ticker,
    queryFn: async () => {
      const res = await fetch(
        `/api/asset/details?ticker=${encodeURIComponent(item!.ticker)}&timeframe=${timeframe}`
      );
      if (!res.ok) throw new Error("No se pudo cargar el gráfico");
      return res.json();
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const { livePrice, liveChangePct, isLiveMarket, flash } = useLiveAssetQuote(
    item?.ticker,
    Boolean(item)
  );

  // Sincronizar la entrada "Hoy" con el precio en vivo si el usuario no editó manualmente
  useEffect(() => {
    if (!item || livePrice == null || entryPreset !== "market") return;
    applyEntryPreset(item, "market", livePrice);
  }, [livePrice, item, entryPreset]);

  const assetCurrency = (assetDetails?.currency || "USD").toUpperCase();
  const assetSymbol =
    assetCurrency === "EUR" ? "€" : assetCurrency === "GBP" ? "£" : assetCurrency === "GBX" || assetCurrency === "GBP" ? "p" : "$";
  const capSymbol = capitalCurrency === "EUR" ? "€" : "$";

  const calc = useMemo(() => {
    const cap = Number(capital.replace(",", "."));
    const rPct = Number(riskPct.replace(",", "."));
    const entry = Number(entryPrice.replace(",", "."));
    const stop = Number(stopLoss.replace(",", "."));
    const target = Number(takeProfit.replace(",", "."));

    if (!Number.isFinite(cap) || cap <= 0 || !Number.isFinite(rPct) || rPct <= 0) {
      return null;
    }
    if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(stop) || stop <= 0 || stop >= entry) {
      return { invalidStop: true as const };
    }

    // Conversión exacta de la divisa de cotización a la divisa del capital (EUR o USD)
    const eurPerUnit =
      typeof assetDetails?.eurPerUnit === "number" && assetDetails.eurPerUnit > 0
        ? assetDetails.eurPerUnit
        : assetCurrency === "EUR"
          ? 1
          : 0.92;
    const eurUsd =
      typeof assetDetails?.liveFxRate === "number" && assetDetails.liveFxRate > 0
        ? assetDetails.liveFxRate
        : 1.08;
    const unitToCapital =
      capitalCurrency === "EUR"
        ? eurPerUnit
        : assetCurrency === "USD"
          ? 1
          : eurPerUnit * eurUsd;

    const maxRiskAmount = cap * (rPct / 100);
    const riskPerShare = entry - stop;
    const riskPerShareInCap = riskPerShare * unitToCapital;
    const stopDistPct = (riskPerShare / entry) * 100;
    const exactShares = maxRiskAmount / riskPerShareInCap;
    const wholeShares = Math.floor(exactShares);
    const positionAmount = exactShares * entry * unitToCapital;
    const capitalUsedPct = (positionAmount / cap) * 100;

    let rr: number | null = null;
    let targetPct: number | null = null;
    if (Number.isFinite(target) && target > entry) {
      rr = (target - entry) / riskPerShare;
      targetPct = ((target - entry) / entry) * 100;
    }

    return {
      invalidStop: false as const,
      maxRiskAmount,
      riskPerShare,
      stopDistPct,
      exactShares,
      wholeShares,
      positionAmount,
      capitalUsedPct,
      rr,
      targetPct,
    };
  }, [capital, riskPct, entryPrice, stopLoss, takeProfit, capitalCurrency, assetCurrency, assetDetails?.eurPerUnit, assetDetails?.liveFxRate]);

  if (!item || typeof document === "undefined") return null;

  const displayPrice = livePrice ?? assetDetails?.currentPrice ?? item.price;
  const displayChangePct = liveChangePct ?? item.change1dPct;
  const isPositive = (displayChangePct ?? 0) >= 0;
  const companyName = assetDetails?.name || assetDetails?.stats?.name || null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle y calculadora de ${item.ticker}`}
      className="fixed inset-0 z-[120] h-[100dvh] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm pt-[max(20px,calc(env(safe-area-inset-top)+12px))] px-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-full sm:max-h-[88dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-white/[0.1] bg-[#0b101b] shadow-2xl overflow-hidden font-sans">
        {/* Header compacto */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-white/[0.07]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="font-mono text-sm sm:text-base font-bold text-white">{item.ticker}</span>
              {item.setup === "pullback" && (
                <span className="px-1.5 py-0.5 rounded border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 text-[10px] font-medium">
                  Pullback
                </span>
              )}
              {item.setup === "breakout" && (
                <span className="px-1.5 py-0.5 rounded border border-sky-400/35 bg-sky-500/15 text-sky-300 text-[10px] font-medium">
                  Breakout
                </span>
              )}
              {displayPrice != null && (
                <span
                  className={`font-mono text-xs sm:text-sm font-semibold tabular-nums transition-colors duration-300 ${
                    flash === "up"
                      ? "text-emerald-300"
                      : flash === "down"
                        ? "text-rose-300"
                        : "text-zinc-100"
                  }`}
                >
                  {assetSymbol}
                  {formatDecimalEs(displayPrice, 2)}
                </span>
              )}
              {displayChangePct != null && (
                <span
                  className={`inline-flex items-center gap-0.5 font-mono text-[11px] sm:text-xs tabular-nums ${
                    isPositive ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {isPositive ? (
                    <TrendingUp className="w-3 h-3" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="w-3 h-3" aria-hidden="true" />
                  )}
                  {formatPercentEs(displayChangePct, 2, true)}
                </span>
              )}
              {isLiveMarket && (
                <span
                  title="Cotización actualizándose cada 5 segundos"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-400/25 text-[9.5px] font-mono text-emerald-300"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse motion-reduce:animate-none" />
                  <span>En vivo</span>
                </span>
              )}
            </div>
            {companyName && companyName.toUpperCase() !== item.ticker.toUpperCase() && (
              <p className="text-[11px] text-zinc-400 truncate mt-0.5 leading-tight">
                {companyName}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={getTrading212InstrumentUrl(item.ticker)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Abrir ${item.ticker} en Trading 212`}
              title={`Abrir ${item.ticker} en Trading 212`}
              className="h-7 sm:h-8 px-2 rounded-lg border border-sky-400/25 bg-sky-500/[0.08] hover:bg-sky-500/15 text-sky-200 hover:text-white inline-flex items-center gap-1 text-[10.5px] font-mono font-medium transition-colors"
            >
              <span>T212</span>
              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => onToggleWatchlist(item.ticker)}
              aria-label={isWatchlisted ? "Quitar de Watchlist" : "Añadir a Watchlist"}
              className={`h-7 w-7 sm:h-8 sm:w-8 rounded-lg border flex items-center justify-center transition-colors ${
                isWatchlisted
                  ? "border-amber-400/40 bg-amber-500/15 text-amber-300"
                  : "border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Star className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isWatchlisted ? "fill-amber-300" : ""}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel"
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-2.5 sm:space-y-3">
          {/* Earnings warning banner if <= 10 days */}
          {item.earningsWarning && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-400/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
              <span>
                <strong>Riesgo de Earnings:</strong> presenta resultados el{" "}
                <span className="font-mono">{item.nextEarningsDate}</span> (
                {item.daysToEarnings === 0
                  ? "hoy"
                  : item.daysToEarnings === 1
                    ? "mañana"
                    : item.daysToEarnings != null && item.daysToEarnings < 0
                      ? "ayer"
                      : `en ${item.daysToEarnings} días`}
                ). Un gap nocturno puede saltar tu Stop Loss.
              </span>
            </div>
          )}

          {/* Quick technical strip */}
          <div className="grid grid-cols-4 gap-1.5 text-center">
            <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/70 px-2 py-1.5">
              <span className="block text-[10px] text-zinc-400">vs SMA 50</span>
              <span className="font-mono text-xs font-semibold text-sky-300 tabular-nums">
                {formatPercentEs(item.distSma50Pct, 1, true)}
              </span>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/70 px-2 py-1.5">
              <span className="block text-[10px] text-zinc-400">vs SMA 200</span>
              <span className="font-mono text-xs font-semibold text-amber-300 tabular-nums">
                {formatPercentEs(item.distSma200Pct, 1, true)}
              </span>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/70 px-2 py-1.5">
              <span className="block text-[10px] text-zinc-400">RSI (14)</span>
              <span className="font-mono text-xs font-semibold text-white tabular-nums">
                {item.rsi14 != null ? formatDecimalEs(item.rsi14, 1) : "—"}
              </span>
            </div>
            <div className="rounded-lg border border-white/[0.06] bg-[#080b11]/70 px-2 py-1.5">
              <span className="block text-[10px] text-zinc-400">Earnings</span>
              <span
                className={`font-mono text-xs font-semibold tabular-nums inline-flex items-center gap-0.5 ${
                  item.earningsWarning ? "text-rose-400" : "text-zinc-200"
                }`}
              >
                <Calendar className="w-2.5 h-2.5 opacity-75" aria-hidden="true" />
                {item.daysToEarnings != null ? `${item.daysToEarnings}d` : "—"}
              </span>
            </div>
          </div>

          {/* TradingView Lightweight Chart */}
          <div className="rounded-xl border border-white/[0.07] bg-[#070a10] p-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="inline-flex items-center gap-1 rounded-md bg-white/[0.04] p-0.5 text-[10.5px] font-mono">
                {(
                  [
                    { id: "15M", label: "1D" },
                    { id: "1M", label: "1M" },
                    { id: "1Y", label: "1A" },
                    { id: "ALL", label: "Todo" },
                  ] as const
                ).map((tf) => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setTimeframe(tf.id)}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      timeframe === tf.id
                        ? "bg-white/[0.12] text-white font-semibold"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowPivotLevels((v) => !v)}
                  aria-pressed={showPivotLevels}
                  title="Mostrar suelos y techos horizontales detectados por pivotes"
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                    showPivotLevels
                      ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 font-semibold"
                      : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  S/R
                </button>
                <button
                  type="button"
                  onClick={() => setShowTrendlines((v) => !v)}
                  aria-pressed={showTrendlines}
                  title="Mostrar directrices de tendencia estrictas (sin perforación)"
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                    showTrendlines
                      ? "border-sky-400/35 bg-sky-500/15 text-sky-200 font-semibold"
                      : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Tend.
                </button>
                <div className="inline-flex items-center gap-0.5 rounded-md bg-white/[0.04] p-0.5 text-[10.5px] font-mono">
                  <button
                    type="button"
                    onClick={() => setChartMode("candles")}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      chartMode === "candles"
                        ? "bg-white/[0.12] text-white font-semibold"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Velas
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode("line")}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      chartMode === "line"
                        ? "bg-white/[0.12] text-white font-semibold"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Línea
                  </button>
                </div>
              </div>
            </div>

            {isLoadingChart ? (
              <div className="h-[220px] rounded-lg bg-white/[0.03] animate-pulse" />
            ) : assetDetails?.candles && assetDetails.candles.length > 0 ? (
              <InteractiveTradingViewChart
                candles={assetDetails.candles}
                currentPrice={displayPrice ?? 0}
                livePrice={livePrice}
                chartMode={chartMode}
                timeframe={timeframe}
                currency={assetDetails.currency || "USD"}
                indicators={DEFAULT_CHART_INDICATORS}
                showPivotLevels={showPivotLevels}
                showTrendlines={showTrendlines}
              />
            ) : (
              <div className="h-[180px] flex items-center justify-center text-xs text-zinc-500">
                No se pudo cargar el histórico de velas para {item.ticker}.
              </div>
            )}
          </div>

          {/* Position Sizing & Stop Loss Calculator */}
          <div className="rounded-xl border border-white/[0.07] bg-[#080b11]/80 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Calculator className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-white">
                  Calculadora de Posición y Stop Loss
                </h3>
                {item.atrPct != null && (
                  <span className="text-[9.5px] font-mono text-zinc-400 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.06]">
                    ATR ±{formatDecimalEs(item.atrPct, 1)}%/d
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 text-[10px] font-mono flex-wrap">
                {displayPrice != null && (
                  <button
                    type="button"
                    onClick={() => applyEntryPreset(item, "market", displayPrice)}
                    className={`px-1.5 py-0.5 rounded border transition-colors ${
                      entryPreset === "market"
                        ? "border-white/25 bg-white/[0.12] text-white font-semibold"
                        : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Hoy {assetSymbol}
                    {formatDecimalEs(displayPrice, 2)}
                  </button>
                )}
                {item.sma50 != null && (
                  <button
                    type="button"
                    onClick={() => applyEntryPreset(item, "sma50")}
                    className={`px-1.5 py-0.5 rounded border transition-colors ${
                      entryPreset === "sma50"
                        ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 font-semibold"
                        : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    SMA50 ${formatDecimalEs(item.sma50, 2)}
                  </button>
                )}
                {item.high52w != null && (
                  <button
                    type="button"
                    onClick={() => applyEntryPreset(item, "breakout")}
                    className={`px-1.5 py-0.5 rounded border transition-colors ${
                      entryPreset === "breakout"
                        ? "border-sky-400/40 bg-sky-500/15 text-sky-200 font-semibold"
                        : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    52s ${formatDecimalEs(item.high52w, 2)}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="block text-[10px] text-zinc-400">Capital</span>
                  <button
                    type="button"
                    onClick={() => setCapitalCurrency((c) => (c === "EUR" ? "USD" : "EUR"))}
                    title="Cambiar divisa de tu capital (conversión FX automática)"
                    className="text-[9.5px] font-mono px-1 rounded border border-white/[0.1] bg-white/[0.04] text-sky-300 hover:bg-white/[0.08]"
                  >
                    {capitalCurrency}
                  </button>
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  aria-label={`Capital en ${capitalCurrency}`}
                  value={capital}
                  onChange={(e) => setCapital(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-sky-400/50"
                />
              </div>
              <label className="space-y-1">
                <span className="block text-[10px] text-zinc-400">Riesgo (%)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className="w-full rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-sky-400/50"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] text-zinc-400">Entrada ({assetSymbol})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={entryPrice}
                  onChange={(e) => {
                    setEntryPrice(e.target.value);
                    setEntryPreset("custom");
                  }}
                  className="w-full rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-sky-400/50"
                />
              </label>
              <label className="space-y-1">
                <span className="block text-[10px] text-rose-300/90">Stop Loss ($)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={stopLoss}
                  onChange={(e) => {
                    setStopLoss(e.target.value);
                    setEntryPreset("custom");
                  }}
                  className="w-full rounded-lg border border-rose-400/25 bg-rose-500/[0.05] px-2.5 py-1.5 text-xs font-mono text-rose-200 focus:outline-none focus:border-rose-400/60"
                />
              </label>
              <label className="space-y-1 col-span-2 sm:col-span-1">
                <span className="block text-[10px] text-emerald-300/90">Objetivo ($)</span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  value={takeProfit}
                  onChange={(e) => setTakeProfit(e.target.value)}
                  placeholder="Opcional"
                  className="w-full rounded-lg border border-emerald-400/25 bg-emerald-500/[0.05] px-2.5 py-1.5 text-xs font-mono text-emerald-200 focus:outline-none focus:border-emerald-400/60"
                />
              </label>
            </div>

            {calc?.invalidStop ? (
              <p className="text-[11px] text-amber-300">
                El Stop Loss debe ser menor que el precio de entrada para calcular la posición.
              </p>
            ) : calc ? (
              <>
                {item.atr14 != null && item.atr14 > 0 && calc.riskPerShare < item.atr14 && (
                  <p className="text-[10.5px] text-amber-300/95 bg-amber-500/10 border border-amber-400/25 rounded-lg px-2.5 py-1.5">
                    Stop más ceñido que 1×ATR (${formatDecimalEs(item.atr14, 2)}): riesgo alto de barrido por ruido diario.
                  </p>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
                  <span className="block text-[10px] text-zinc-400">Acciones a comprar</span>
                  <span className="font-mono text-sm font-semibold text-white tabular-nums">
                    {formatDecimalEs(calc.exactShares, 2)}
                  </span>
                  <span className="block text-[9.5px] font-mono text-zinc-500">
                    ({calc.wholeShares} enteras)
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
                  <span className="block text-[10px] text-zinc-400">Importe posición</span>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      calc.capitalUsedPct > 100 ? "text-amber-300" : "text-white"
                    }`}
                  >
                    {formatDecimalEs(calc.positionAmount, 0)} {capSymbol}
                  </span>
                  <span className="block text-[9.5px] font-mono text-zinc-500">
                    {formatDecimalEs(calc.capitalUsedPct, 1)}% del capital
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
                  <span className="block text-[10px] text-zinc-400">Riesgo máximo</span>
                  <span className="font-mono text-sm font-semibold text-rose-300 tabular-nums">
                    -{formatDecimalEs(calc.maxRiskAmount, 2)} {capSymbol}
                  </span>
                  <span className="block text-[9.5px] font-mono text-zinc-500">
                    Stop -{formatDecimalEs(calc.stopDistPct, 1)}%
                  </span>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-1.5">
                  <span className="block text-[10px] text-zinc-400">Beneficio / Riesgo</span>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      calc.rr == null
                        ? "text-zinc-400"
                        : calc.rr >= 2
                          ? "text-emerald-400"
                          : calc.rr >= 1.2
                            ? "text-amber-300"
                            : "text-rose-400"
                    }`}
                  >
                    {calc.rr != null ? `${formatDecimalEs(calc.rr, 2)} : 1` : "—"}
                  </span>
                  <span className="block text-[9.5px] font-mono text-zinc-500">
                    {calc.targetPct != null ? `+${formatDecimalEs(calc.targetPct, 1)}% obj.` : "Sin objetivo"}
                  </span>
                </div>
              </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Footer CTA */}
        <div className="shrink-0 px-3 sm:px-4 pt-2 pb-[max(10px,env(safe-area-inset-bottom))] border-t border-white/[0.07] bg-[#080b11] space-y-1.5">
          {tgMessage && (
            <p
              className={`text-[10.5px] leading-snug ${
                tgState === "error" ? "text-amber-300" : "text-emerald-300"
              }`}
            >
              {tgMessage}
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleSendTelegram()}
              disabled={tgState === "sending"}
              title="Genera con Gemini el informe estilo operativa y lo envía a tu Telegram"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-50 shrink-0 ${
                tgState === "sent"
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "border-sky-400/30 bg-sky-500/12 text-sky-200 hover:bg-sky-500/20"
              }`}
            >
              {tgState === "sending" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : tgState === "sent" ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>
                {tgState === "sending"
                  ? "Enviando…"
                  : tgState === "sent"
                    ? "Enviado"
                    : "Telegram"}
              </span>
            </button>

            {onOpenFundamentals && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFundamentals(item.ticker);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-400/35 bg-purple-500/20 text-purple-100 hover:bg-purple-500/30 text-xs font-medium transition-colors shrink-0"
              >
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ver Fundamentales</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
