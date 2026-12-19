"use client";

import ModalPortal from "@/components/ui/ModalPortal";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Search, X } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  formatCompactCurrencyEs,
  formatMultipleEs,
  formatPercentEs,
} from "@/lib/fundamentalFormat";
import type {
  CompanyFundamentalsData,
  FundamentalHistoryPoint,
  FundamentalPeriodType,
} from "@/types/fundamentals";

export type ComparableMetricKey =
  | "revenue"
  | "netIncome"
  | "grossMargin"
  | "ebitdaMargin"
  | "operatingMargin"
  | "netMargin"
  | "fcfMargin"
  | "roe"
  | "roic"
  | "operatingCashFlow"
  | "capex"
  | "freeCashFlow"
  | "netDebtToEbitda"
  | "interestCoverage";

interface MetricCompareModalProps {
  open: boolean;
  onClose: () => void;
  baseTicker: string;
  baseHistory: FundamentalHistoryPoint[];
  periodType: FundamentalPeriodType;
  metricKey: ComparableMetricKey;
  metricLabel: string;
  unitKind: "currency" | "percent" | "multiple";
  currency: string;
  suggestedPeers?: string[];
}

const DEFAULT_SUGGESTIONS = ["MSFT", "AAPL", "NVDA", "GOOGL", "AMZN", "META"];

interface SectorPeersResponse {
  ticker: string;
  industry: string | null;
  sector: string | null;
  peers: Array<{ ticker: string; name: string }>;
}

export default function MetricCompareModal({
  open,
  onClose,
  baseTicker,
  baseHistory,
  periodType,
  metricKey,
  metricLabel,
  unitKind,
  currency,
  suggestedPeers = [],
}: MetricCompareModalProps) {
  const { data: sectorPeersData, isFetching: isLoadingPeers } = useQuery<SectorPeersResponse>({
    queryKey: ["fundamentals-sector-peers", baseTicker],
    queryFn: async () => {
      const res = await fetch(
        `/api/fundamentals/peers?ticker=${encodeURIComponent(baseTicker)}`
      );
      if (!res.ok) return { ticker: baseTicker, industry: null, sector: null, peers: [] };
      return res.json();
    },
    enabled: open && !!baseTicker,
    staleTime: 24 * 60 * 60_000,
    retry: false,
  });

  const quickChoices = useMemo(() => {
    const baseUpper = baseTicker.toUpperCase();
    const apiPeers = (sectorPeersData?.peers || []).filter(
      (p) => p.ticker && p.ticker.toUpperCase() !== baseUpper
    );
    if (apiPeers.length > 0) {
      return apiPeers.slice(0, 6);
    }
    const propPeers = suggestedPeers
      .map((s) => s.toUpperCase())
      .filter((s, idx, arr) => s && s !== baseUpper && arr.indexOf(s) === idx)
      .map((ticker) => ({ ticker, name: ticker }));
    if (propPeers.length > 0) {
      return propPeers.slice(0, 6);
    }
    // Solo usar fallback genérico si ya terminó la búsqueda de pares del sector y vino vacía
    if (isLoadingPeers) return [];
    return DEFAULT_SUGGESTIONS.filter((s) => s !== baseUpper)
      .slice(0, 6)
      .map((ticker) => ({ ticker, name: ticker }));
  }, [baseTicker, sectorPeersData, suggestedPeers, isLoadingPeers]);

  const [peerTicker, setPeerTicker] = useState<string>("");
  const [inputVal, setInputVal] = useState<string>("");
  const [userPicked, setUserPicked] = useState<boolean>(false);

  // Reiniciar selección automática al cambiar de empresa base
  useEffect(() => {
    setUserPicked(false);
    setPeerTicker("");
    setInputVal("");
  }, [baseTicker]);

  // Seleccionar automáticamente el primer par del mismo sector al cargar
  useEffect(() => {
    if (!open || userPicked) return;
    const first = quickChoices[0]?.ticker;
    if (first && (!peerTicker || peerTicker.toUpperCase() === baseTicker.toUpperCase())) {
      setPeerTicker(first);
      setInputVal(first);
    }
  }, [open, userPicked, quickChoices, peerTicker, baseTicker]);

  // Bloquear scroll de la página mientras el modal esté abierto y cerrar con Escape
  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  const { data: peerData, isFetching, error } = useQuery<CompanyFundamentalsData>({
    queryKey: ["fundamentals-compare", peerTicker, periodType],
    queryFn: async () => {
      const res = await fetch(
        `/api/fundamentals?ticker=${encodeURIComponent(peerTicker)}&period=${periodType}&section=core`
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "No se pudo cargar la empresa comparable");
      return json;
    },
    enabled: open && !!peerTicker,
    staleTime: 30 * 60_000,
    retry: false,
  });

  // Normalizar periodo por calendario (trimestre natural o año natural) para alinear empresas con cierres fiscales distintos
  const getCalendarBucket = (pt: FundamentalHistoryPoint) => {
    const match = /^(\d{4})-(\d{2})/.exec(pt.date || "");
    if (!match) return { key: pt.period, label: pt.period, sortDate: pt.date || pt.period };
    const year = match[1];
    const month = Number(match[2]);
    if (periodType === "annual") {
      return { key: year, label: year, sortDate: `${year}-12-31` };
    }
    const q = Math.min(4, Math.max(1, Math.ceil(month / 3)));
    const qEndMonth = String(q * 3).padStart(2, "0");
    return {
      key: `${year}-Q${q}`,
      label: `T${q} '${year.slice(2)}`,
      sortDate: `${year}-${qEndMonth}-30`,
    };
  };

  const mergedSeries = useMemo(() => {
    const byBucket = new Map<
      string,
      { period: string; sortDate: string; base: number | null; peer: number | null }
    >();

    for (const pt of baseHistory) {
      const val = pt[metricKey] as number | null | undefined;
      if (val == null || !Number.isFinite(val)) continue;
      const bucket = getCalendarBucket(pt);
      byBucket.set(bucket.key, {
        period: bucket.label,
        sortDate: bucket.sortDate,
        base: val,
        peer: null,
      });
    }

    for (const pt of peerData?.history || []) {
      const val = pt[metricKey] as number | null | undefined;
      if (val == null || !Number.isFinite(val)) continue;
      const bucket = getCalendarBucket(pt);
      const existing = byBucket.get(bucket.key);
      if (existing) {
        existing.peer = val;
      } else {
        byBucket.set(bucket.key, {
          period: bucket.label,
          sortDate: bucket.sortDate,
          base: null,
          peer: val,
        });
      }
    }

    return Array.from(byBucket.values()).sort((a, b) => a.sortDate.localeCompare(b.sortDate));
  }, [baseHistory, peerData, metricKey, periodType]);

  const peerCurrency = peerData?.profile?.financialCurrency || currency;

  const formatVal = (val: number | null | undefined, cur = currency) => {
    if (val == null || !Number.isFinite(val)) return "—";
    if (unitKind === "percent") return formatPercentEs(val, 1);
    if (unitKind === "multiple") return formatMultipleEs(val, 2);
    return formatCompactCurrencyEs(val, cur);
  };

  const formatAxisVal = (val: number) => {
    if (!Number.isFinite(val)) return "—";
    if (unitKind === "percent") return formatPercentEs(val, 0);
    if (unitKind === "multiple") return formatMultipleEs(val, 1);
    return formatCompactCurrencyEs(val, currency, 1);
  };

  if (!open) return null;

  const latestBase = [...mergedSeries].reverse().find((r) => r.base != null)?.base ?? null;
  const latestPeer = [...mergedSeries].reverse().find((r) => r.peer != null)?.peer ?? null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Comparar ${metricLabel}`}
        className="fixed inset-0 z-[120] h-[100dvh] flex items-end sm:items-center justify-center bg-black/75 pt-[max(20px,calc(env(safe-area-inset-top)+12px))] px-0 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-2xl max-h-full sm:max-h-[88dvh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl border border-white/[0.1] bg-[#0e131f] p-4 sm:p-6 pb-[max(16px,env(safe-area-inset-bottom))] space-y-4 font-sans shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-sky-300 font-medium">
              <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Comparar métrica ({periodType === "annual" ? "Anual" : periodType === "ttm" ? "TTM" : "Trimestral"})</span>
            </div>
            <h3 className="mt-1 text-base sm:text-lg font-semibold text-white truncate">
              {metricLabel}: {baseTicker} {peerTicker ? `frente a ${peerTicker}` : ""}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar comparador"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Peer selector */}
        <div className="space-y-2.5">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = inputVal.trim().toUpperCase();
              if (clean && clean !== baseTicker.toUpperCase()) {
                setUserPicked(true);
                setPeerTicker(clean);
              }
            }}
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value.toUpperCase())}
                placeholder="Buscar ticker (ej. MSFT, BABA, AMD)"
                className="w-full rounded-lg border border-white/[0.1] bg-[#080b11] pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-sky-400/60"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium hover:bg-emerald-500/25 transition-colors shrink-0"
            >
              Comparar
            </button>
          </form>

          <div className="space-y-1.5">
            <span className="text-[11px] text-zinc-400 block">
              {isLoadingPeers
                ? "Buscando empresas del mismo sector…"
                : sectorPeersData?.industry
                  ? `Mismo sector (${sectorPeersData.industry})`
                  : sectorPeersData?.sector
                    ? `Mismo sector (${sectorPeersData.sector})`
                    : "Comparables rápidos"}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {isLoadingPeers
                ? Array.from({ length: 5 }).map((_, i) => (
                    <span
                      key={i}
                      className="h-6 w-14 rounded-md bg-white/[0.04] border border-white/[0.06] animate-pulse"
                    />
                  ))
                : quickChoices.map((peer) => (
                    <button
                      key={peer.ticker}
                      type="button"
                      title={peer.name}
                      onClick={() => {
                        setUserPicked(true);
                        setInputVal(peer.ticker);
                        setPeerTicker(peer.ticker);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors border ${
                        peerTicker === peer.ticker
                          ? "bg-sky-500/15 border-sky-400/40 text-sky-300"
                          : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-white"
                      }`}
                    >
                      {peer.ticker}
                    </button>
                  ))}
            </div>
          </div>
        </div>

        {/* Latest KPI comparison */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-3">
            <span className="text-[11px] text-emerald-300 font-mono block">{baseTicker} (activo actual)</span>
            <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
              {formatVal(latestBase)}
            </span>
          </div>
          <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.06] p-3">
            <span className="text-[11px] text-sky-300 font-mono block">
              {peerTicker} {isFetching ? "(cargando…)" : "(comparable)"}
            </span>
            <span className="mt-1 block text-base sm:text-lg font-semibold font-mono tabular-nums text-white">
              {formatVal(latestPeer, peerCurrency)}
            </span>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-amber-300">
            {error.message}
          </p>
        )}

        {/* Chart */}
        <div className="h-64 sm:h-72 w-full pt-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={mergedSeries} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis
                dataKey="period"
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
                tickLine={false}
                minTickGap={20}
              />
              <YAxis
                tick={{ fill: "#94a3b8", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={70}
                tickFormatter={(v) => formatAxisVal(Number(v))}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0a0e17",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: "10px",
                  fontSize: "12px",
                }}
                formatter={(val, name) => [
                  formatVal(
                    typeof val === "number" ? val : null,
                    name === "base" ? currency : peerCurrency
                  ),
                  name === "base" ? baseTicker : peerTicker,
                ]}
              />
              <Line
                type="monotone"
                dataKey="base"
                name="base"
                stroke="#34d399"
                strokeWidth={2.2}
                dot={{ r: 2.5, fill: "#34d399" }}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="peer"
                name="peer"
                stroke="#38bdf8"
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={{ r: 2.5, fill: "#38bdf8" }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {unitKind === "currency" &&
          peerData?.profile?.financialCurrency &&
          peerData.profile.financialCurrency !== currency && (
            <p className="text-[11px] text-amber-300/90">
              Nota: {baseTicker} reporta en {currency} y {peerTicker} en{" "}
              {peerData.profile.financialCurrency}. Para comparar empresas con distinta divisa, los
              márgenes porcentuales son más directos.
            </p>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
