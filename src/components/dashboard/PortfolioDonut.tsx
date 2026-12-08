"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";
import { Layers } from "lucide-react";
import { T212Position } from "@/types/trading212";
import { formatEur, cleanTicker, isETF } from "@/lib/utils";
import { formatDecimalEs } from "@/lib/fundamentalFormat";
import type { TickerSectorInfo } from "@/app/api/portfolio/sectors/route";

interface PortfolioDonutProps {
  positions?: T212Position[];
  totalValue: number;
}

type DistributionMode = "sector" | "asset";

interface SliceItem {
  id: string;
  name: string;
  shortName: string;
  value: number;
  weight: number;
  color: string;
  tickers: string[];
  hasEtfContribution: boolean;
  directValue: number;
  etfValue: number;
}

const SECTOR_META: Record<string, { label: string; shortLabel: string; color: string }> = {
  etf: { label: "ETF", shortLabel: "ETF", color: "#eab308" },
  technology: { label: "Tecnología", shortLabel: "Tecnología", color: "#38bdf8" },
  financial_services: { label: "Servicios financieros", shortLabel: "Financiero", color: "#a78bfa" },
  communication_services: { label: "Comunicación", shortLabel: "Comunicación", color: "#f472b6" },
  consumer_cyclical: { label: "Consumo cíclico", shortLabel: "Cons. cíclico", color: "#fb7185" },
  healthcare: { label: "Salud", shortLabel: "Salud", color: "#a3e635" },
  consumer_defensive: { label: "Consumo defensivo", shortLabel: "Cons. defens.", color: "#d4a373" },
  industrials: { label: "Industria", shortLabel: "Industria", color: "#34d399" },
  energy: { label: "Energía", shortLabel: "Energía", color: "#f59e0b" },
  basic_materials: { label: "Materiales", shortLabel: "Materiales", color: "#2dd4bf" },
  utilities: { label: "Servicios públicos", shortLabel: "Serv. públicos", color: "#60a5fa" },
  realestate: { label: "Inmobiliario", shortLabel: "Inmobiliario", color: "#c084fc" },
  other: { label: "Otros", shortLabel: "Otros", color: "#94a3b8" },
};

const ASSET_COLORS = [
  "#34d399",
  "#38bdf8",
  "#a78bfa",
  "#f472b6",
  "#fb7185",
  "#eab308",
  "#94a3b8",
];

interface TooltipPayloadItem {
  payload: SliceItem;
}

function CustomPieTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0].payload;

  return (
    <div className="bg-[#0a0e17]/95 border border-white/[0.12] rounded-lg px-2.5 py-2 shadow-2xl backdrop-blur-md text-[11px] space-y-1 max-w-[210px]">
      <div className="flex items-center gap-1.5">
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span className="font-semibold text-white truncate">{item.name}</span>
      </div>

      <div className="space-y-0.5 font-mono text-[10.5px] tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="text-zinc-400">Peso:</span>
          <span className="text-emerald-400 font-semibold">
            {formatDecimalEs(item.weight, 1)}%
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-zinc-400">Valor:</span>
          <span className="text-zinc-100">{formatEur(item.value)}</span>
        </div>
        {item.hasEtfContribution && item.directValue > 0 && item.etfValue > 0 && (
          <div className="pt-1 mt-1 border-t border-white/[0.07] space-y-0.5 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Acciones:</span>
              <span className="text-zinc-200">{formatEur(item.directValue)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">Vía ETFs:</span>
              <span className="text-sky-300">{formatEur(item.etfValue)}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface PieLabelProps {
  cx?: number;
  cy?: number;
  midAngle?: number;
  outerRadius?: number;
  percent?: number;
}

function makeSliceLabelRenderer(isCompact: boolean) {
  return function renderInsideSliceLabel({
    cx = 0,
    cy = 0,
    midAngle = 0,
    outerRadius = 0,
    percent = 0,
  }: PieLabelProps) {
    const pct = percent * 100;
    const minPct = isCompact ? 10.5 : 8.5;
    if (pct < minPct) return null;
    const RADIAN = Math.PI / 180;
    const radius = outerRadius * (pct >= 20 ? 0.56 : 0.68);
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);

    return (
      <text
        x={x}
        y={y}
        fill="#080b11"
        textAnchor="middle"
        dominantBaseline="central"
        className="font-mono font-bold pointer-events-none select-none"
        style={{ fontSize: isCompact ? "9.5px" : "10.5px" }}
      >
        {isCompact ? `${Math.round(pct)}%` : `${formatDecimalEs(pct, 1)}%`}
      </text>
    );
  };
}

const SECTORS_LOCAL_STORAGE_KEY = "portfolio_sectors_cache_v1";

function readLocalSectorCache(): Record<string, TickerSectorInfo> | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(SECTORS_LOCAL_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Record<string, TickerSectorInfo>;
    return parsed && typeof parsed === "object" && Object.keys(parsed).length > 0
      ? parsed
      : undefined;
  } catch {
    return undefined;
  }
}

function writeLocalSectorCache(map: Record<string, TickerSectorInfo>) {
  if (typeof window === "undefined") return;
  try {
    const prev = readLocalSectorCache() || {};
    window.localStorage.setItem(
      SECTORS_LOCAL_STORAGE_KEY,
      JSON.stringify({ ...prev, ...map })
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export default function PortfolioDonut({
  positions = [],
  totalValue = 0,
}: PortfolioDonutProps) {
  const [viewMode, setViewMode] = useState<DistributionMode>("sector");
  // false = sectores reales (ETFs desglosados); true = mostrar bloque "ETF" agrupado
  const [groupEtfs, setGroupEtfs] = useState<boolean>(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [isAnimating, setIsAnimating] = useState<boolean>(true);

  const lookThroughEtfs = !groupEtfs;
  const activeIndex = hoveredIndex ?? pinnedIndex;

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mqMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mqMobile = window.matchMedia("(max-width: 639px)");
    setReducedMotion(mqMotion.matches);
    setIsMobile(mqMobile.matches);
    const onMotion = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    const onMobile = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mqMotion.addEventListener("change", onMotion);
    mqMobile.addEventListener("change", onMobile);
    return () => {
      mqMotion.removeEventListener("change", onMotion);
      mqMobile.removeEventListener("change", onMobile);
    };
  }, []);

  const safePositions = useMemo(
    () => (Array.isArray(positions) ? positions.filter((p) => (p.currentValue || 0) > 0) : []),
    [positions]
  );

  const uniqueTickers = useMemo(() => {
    const set = new Set<string>();
    for (const p of safePositions) {
      const sym = (p.ticker || "").trim().toUpperCase();
      if (sym) set.add(sym);
    }
    return Array.from(set).sort();
  }, [safePositions]);

  const { data: sectorMap, isFetching: isFetchingSectors } = useQuery<
    Record<string, TickerSectorInfo>
  >({
    queryKey: ["portfolio-sectors", uniqueTickers.join(",")],
    initialData: () => readLocalSectorCache(),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      if (uniqueTickers.length === 0) return {};
      const res = await fetch(
        `/api/portfolio/sectors?tickers=${encodeURIComponent(uniqueTickers.join(","))}`
      );
      if (!res.ok) return readLocalSectorCache() || {};
      const json = (await res.json()) as { sectors?: Record<string, TickerSectorInfo> };
      const fresh = json.sectors || {};
      if (Object.keys(fresh).length > 0) {
        writeLocalSectorCache(fresh);
      }
      return fresh;
    },
    enabled: uniqueTickers.length > 0,
    staleTime: 60 * 60_000,
    retry: false,
  });

  const hasLookThroughEtfs = useMemo(() => {
    if (!sectorMap) return false;
    return safePositions.some((p) => {
      const key = (p.ticker || "").trim().toUpperCase();
      const info = sectorMap[key];
      return Boolean(
        info?.isEtf && info.sectorWeights && Object.keys(info.sectorWeights).length > 0
      );
    });
  }, [safePositions, sectorMap]);

  const portfolioSum = useMemo(() => {
    const sum = safePositions.reduce((acc, p) => acc + (p.currentValue || 0), 0);
    return sum > 0 ? sum : totalValue;
  }, [safePositions, totalValue]);

  const sectorSlices = useMemo<SliceItem[]>(() => {
    if (safePositions.length === 0 || portfolioSum <= 0) return [];

    const buckets = new Map<
      string,
      {
        value: number;
        directValue: number;
        etfValue: number;
        tickers: Map<string, number>;
        hasEtfContribution: boolean;
      }
    >();

    const addBucket = (
      sectorKey: string,
      amount: number,
      tickerLabel: string | null,
      fromEtf: boolean
    ) => {
      if (amount <= 0) return;
      const prev = buckets.get(sectorKey) ?? {
        value: 0,
        directValue: 0,
        etfValue: 0,
        tickers: new Map<string, number>(),
        hasEtfContribution: false,
      };
      prev.value += amount;
      if (fromEtf) {
        prev.etfValue += amount;
        prev.hasEtfContribution = true;
      } else {
        prev.directValue += amount;
        if (tickerLabel) {
          prev.tickers.set(tickerLabel, (prev.tickers.get(tickerLabel) ?? 0) + amount);
        }
      }
      buckets.set(sectorKey, prev);
    };

    for (const pos of safePositions) {
      const val = pos.currentValue || 0;
      const rawKey = (pos.ticker || "").trim().toUpperCase();
      const displayTicker = cleanTicker(pos.ticker || "");
      const info = sectorMap?.[rawKey];
      const detectedEtf = info ? info.isEtf : isETF(pos);

      if (detectedEtf) {
        if (
          lookThroughEtfs &&
          info?.sectorWeights &&
          Object.keys(info.sectorWeights).length > 0
        ) {
          for (const [secKey, frac] of Object.entries(info.sectorWeights)) {
            if (frac > 0) {
              addBucket(secKey, val * frac, null, true);
            }
          }
        } else {
          addBucket("etf", val, displayTicker, false);
        }
      } else {
        const secKey = info?.sector || "other";
        addBucket(secKey, val, displayTicker, false);
      }
    }

    const rawList: SliceItem[] = Array.from(buckets.entries())
      .map(([key, b]) => {
        const meta = SECTOR_META[key] ?? SECTOR_META.other;
        const sortedTickers = Array.from(b.tickers.entries())
          .sort((a, c) => c[1] - a[1])
          .map(([t]) => t);
        return {
          id: key,
          name: meta.label,
          shortName: meta.shortLabel,
          value: b.value,
          weight: (b.value / portfolioSum) * 100,
          color: meta.color,
          tickers: sortedTickers,
          hasEtfContribution: b.hasEtfContribution,
          directValue: b.directValue,
          etfValue: b.etfValue,
        };
      })
      .sort((a, b) => b.value - a.value);

    // Compacto: máximo 5 sectores principales + "Otros" para mantener ~200px de alto en móvil
    const MAX_PRIMARY = 5;
    if (rawList.length <= MAX_PRIMARY + 1) return rawList;

    const major: SliceItem[] = [];
    const minor: SliceItem[] = [];
    for (const item of rawList) {
      if (item.id === "other" || major.length >= MAX_PRIMARY) {
        minor.push(item);
      } else {
        major.push(item);
      }
    }
    if (minor.length === 0) return major;

    const otherVal = minor.reduce((s, m) => s + m.value, 0);
    const otherDirect = minor.reduce((s, m) => s + m.directValue, 0);
    const otherEtf = minor.reduce((s, m) => s + m.etfValue, 0);
    const otherTickers = Array.from(new Set(minor.flatMap((m) => m.tickers)));
    major.push({
      id: "other",
      name: SECTOR_META.other.label,
      shortName: SECTOR_META.other.shortLabel,
      value: otherVal,
      weight: (otherVal / portfolioSum) * 100,
      color: SECTOR_META.other.color,
      tickers: otherTickers,
      hasEtfContribution: minor.some((m) => m.hasEtfContribution),
      directValue: otherDirect,
      etfValue: otherEtf,
    });

    return major;
  }, [safePositions, portfolioSum, sectorMap, lookThroughEtfs]);

  const assetSlices = useMemo<SliceItem[]>(() => {
    if (safePositions.length === 0 || portfolioSum <= 0) return [];
    const sorted = [...safePositions].sort(
      (a, b) => (b.currentValue || 0) - (a.currentValue || 0)
    );
    const top = sorted.slice(0, 5);
    const rest = sorted.slice(5);
    const list: SliceItem[] = top.map((p, idx) => {
      const val = p.currentValue || 0;
      const ticker = cleanTicker(p.ticker || "");
      return {
        id: p.ticker || ticker,
        name: ticker,
        shortName: ticker,
        value: val,
        weight: (val / portfolioSum) * 100,
        color: ASSET_COLORS[idx % ASSET_COLORS.length],
        tickers: p.name ? [p.name] : [],
        hasEtfContribution: false,
        directValue: val,
        etfValue: 0,
      };
    });

    if (rest.length > 0) {
      const restVal = rest.reduce((acc, p) => acc + (p.currentValue || 0), 0);
      list.push({
        id: "others-assets",
        name: "Otros",
        shortName: "Otros",
        value: restVal,
        weight: (restVal / portfolioSum) * 100,
        color: "#94a3b8",
        tickers: rest.slice(0, 4).map((p) => cleanTicker(p.ticker || "")),
        hasEtfContribution: false,
        directValue: restVal,
        etfValue: 0,
      });
    }
    return list;
  }, [safePositions, portfolioSum]);

  const activeData = viewMode === "sector" ? sectorSlices : assetSlices;
  const chartAnimationKey = `${viewMode}-${groupEtfs ? "grp" : "lt"}`;
  const selectedItem = activeIndex !== null ? activeData[activeIndex] ?? null : null;
  const sliceLabelRenderer = useMemo(() => makeSliceLabelRenderer(isMobile), [isMobile]);

  useEffect(() => {
    setHoveredIndex(null);
    setPinnedIndex(null);
    if (reducedMotion) {
      setIsAnimating(false);
      return;
    }
    setIsAnimating(true);
    const timer = window.setTimeout(() => setIsAnimating(false), 520);
    return () => window.clearTimeout(timer);
  }, [viewMode, groupEtfs, reducedMotion]);

  if (safePositions.length === 0) return null;

  return (
    <section
      aria-label="Distribución de cartera"
      className="border-t border-white/[0.06] pt-3 pb-2 space-y-2.5 font-sans"
    >
      {/* Cabecera en una sola fila compacta */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400 truncate">
            {viewMode === "sector" ? "Por sector" : "Por activo"}
          </span>
          {viewMode === "sector" && isFetchingSectors && !sectorMap && (
            <span className="text-[10px] font-mono text-zinc-500 animate-pulse">…</span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {viewMode === "sector" && hasLookThroughEtfs && (
            <button
              type="button"
              onClick={() => setGroupEtfs((prev) => !prev)}
              aria-pressed={groupEtfs}
              title={
                groupEtfs
                  ? "Mostrando ETFs agrupados (pulsa para ver sectores reales)"
                  : "Agrupar ETFs en una sola porción"
              }
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 ${
                groupEtfs
                  ? "bg-amber-500/15 border-amber-400/40 text-amber-300"
                  : "bg-white/[0.03] border-white/[0.08] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Layers className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Ver ETFs</span>
              <span className="sm:hidden">ETFs</span>
            </button>
          )}

          <div
            role="tablist"
            aria-label="Agrupación de la cartera"
            className="inline-flex items-center rounded-md bg-white/[0.04] border border-white/[0.07] p-0.5 text-[10px] font-mono"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "sector"}
              onClick={() => setViewMode("sector")}
              className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                viewMode === "sector"
                  ? "bg-white/[0.12] text-white font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Sector
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "asset"}
              onClick={() => setViewMode("asset")}
              className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                viewMode === "asset"
                  ? "bg-white/[0.12] text-white font-semibold"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              Activo
            </button>
          </div>
        </div>
      </div>

      {/* Cuerpo lado a lado (también en móvil 390px) */}
      <div className="flex flex-row items-center gap-3 sm:gap-6">
        {/* Tarta compacta a la izquierda */}
        <div className="w-[136px] h-[136px] sm:w-[176px] sm:h-[176px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                key={chartAnimationKey}
                data={activeData}
                cx="50%"
                cy="50%"
                innerRadius={0}
                outerRadius="94%"
                startAngle={90}
                endAngle={-270}
                paddingAngle={0.8}
                dataKey="value"
                stroke="#080b11"
                strokeWidth={1.8}
                labelLine={false}
                label={sliceLabelRenderer}
                isAnimationActive={isAnimating && !reducedMotion}
                animationBegin={0}
                animationDuration={460}
                animationEasing="ease-out"
                onMouseEnter={(_, idx) => {
                  if (!isMobile) setHoveredIndex(idx);
                }}
                onMouseLeave={() => {
                  if (!isMobile) setHoveredIndex(null);
                }}
                onClick={(_, idx) => setPinnedIndex((prev) => (prev === idx ? null : idx))}
              >
                {activeData.map((entry, idx) => {
                  const isDimmed = activeIndex !== null && activeIndex !== idx;
                  return (
                    <Cell
                      key={entry.id}
                      fill={entry.color}
                      fillOpacity={isDimmed ? 0.38 : 0.96}
                      style={{
                        transition: "fill-opacity 160ms ease",
                        cursor: "pointer",
                      }}
                    />
                  );
                })}
              </Pie>
              <Tooltip content={<CustomPieTooltip />} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        {/* Leyenda compacta de 1 línea por fila a la derecha */}
        <div className="flex-1 min-w-0 divide-y divide-white/[0.04]">
          {activeData.map((item, idx) => {
            const isHighlighted = activeIndex === idx;
            const desktopTickers =
              viewMode === "sector"
                ? [
                    item.tickers.slice(0, 3).join(" · "),
                    item.hasEtfContribution
                      ? item.tickers.length > 0
                        ? "+ ETFs"
                        : "Vía ETFs"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")
                : "";

            return (
              <div
                key={`${chartAnimationKey}-${item.id}`}
                onMouseEnter={() => {
                  if (!isMobile) setHoveredIndex(idx);
                }}
                onMouseLeave={() => {
                  if (!isMobile) setHoveredIndex(null);
                }}
                onClick={() => setPinnedIndex((prev) => (prev === idx ? null : idx))}
                className={`flex items-center justify-between gap-2 py-1 px-1 rounded transition-colors duration-150 cursor-pointer ${
                  isHighlighted ? "bg-white/[0.06]" : "hover:bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-[11.5px] sm:text-xs font-medium text-zinc-200 truncate">
                    <span className="sm:hidden">{item.shortName}</span>
                    <span className="hidden sm:inline">{item.name}</span>
                  </span>
                  {desktopTickers && (
                    <span className="hidden md:inline text-[10.5px] font-mono text-zinc-500 truncate">
                      {desktopTickers}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                  <span className="text-[11px] text-zinc-500 hidden sm:inline">
                    {formatEur(item.value)}
                  </span>
                  <span className="text-[11.5px] sm:text-xs font-semibold text-zinc-100 min-w-[40px] text-right">
                    {formatDecimalEs(item.weight, 1)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Micro-detalle interactivo al tocar/seleccionar una porción o fila */}
      {selectedItem && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1.5 border-t border-white/[0.05] text-[11px] font-mono text-zinc-300">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: selectedItem.color }}
            />
            <span className="font-sans font-medium text-white truncate">
              {selectedItem.name}
            </span>
            <span className="text-zinc-400 truncate">
              {selectedItem.tickers.length > 0
                ? `${selectedItem.tickers.slice(0, 4).join(" · ")}${
                    selectedItem.hasEtfContribution ? " + ETFs" : ""
                  }`
                : selectedItem.hasEtfContribution
                  ? "Vía ETFs"
                  : ""}
            </span>
          </div>
          <span className="tabular-nums text-emerald-400 shrink-0">
            {formatEur(selectedItem.value)} ({formatDecimalEs(selectedItem.weight, 1)}%)
          </span>
        </div>
      )}
    </section>
  );
}
