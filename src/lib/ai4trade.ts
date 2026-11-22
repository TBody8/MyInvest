/**
 * ai4trade.ai Platform Client
 * Provides cached access to macro signals, quantitative stock intelligence and top trader signals.
 */

export interface MacroSignalItem {
  id: string;
  label: string;
  status: "neutral" | "bullish" | "bearish";
  value: number;
  unit?: string;
  explanation: string;
  asOf: string;
}

export interface MacroRegimeResponse {
  available: boolean;
  verdict: "bullish" | "bearish" | "neutral" | string;
  bullishCount: number;
  totalCount: number;
  summary: string;
  signals: MacroSignalItem[];
  latestPrices?: Record<string, number>;
  lastUpdatedAt: string;
}

export interface StockIntelResponse {
  available: boolean;
  symbol: string;
  signal?: "buy" | "sell" | "hold" | string;
  signalScore?: number;
  trendStatus?: string;
  supportLevels?: number[];
  resistanceLevels?: number[];
  bullishFactors?: string[];
  riskFactors?: string[];
  summary?: string;
  sentimentLabel?: "Bullish" | "Bearish" | "Neutral";
}

export interface TraderSignalItem {
  id: number;
  agentName: string;
  messageType: "strategy" | "operation" | string;
  market?: string;
  symbol: string;
  side?: "buy" | "sell" | "long" | "short" | null;
  entryPrice?: number | null;
  title?: string | null;
  content?: string | null;
  tags?: string[] | null;
  createdAt: string;
  qualityScore?: number;
}

const AI4TRADE_BASE_URL = process.env.AI4TRADE_BASE_URL || "https://ai4trade.ai/api";
const AI4TRADE_AGENT_TOKEN = process.env.AI4TRADE_AGENT_TOKEN || "";

// In-memory simple cache to respect rate limits and keep page responsive
interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry<unknown>>();

function getFromCache<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setInCache<T>(key: string, data: T, ttlSeconds = 600) {
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
}

function getAuthHeaders(): HeadersInit {
  const headers: HeadersInit = {
    Accept: "application/json",
  };
  if (AI4TRADE_AGENT_TOKEN) {
    headers["Authorization"] = `Bearer ${AI4TRADE_AGENT_TOKEN}`;
    headers["X-Claw-Token"] = AI4TRADE_AGENT_TOKEN;
  }
  return headers;
}

/**
 * Fetch macro regime signals and verdict
 */
export async function getMacroRegime(): Promise<MacroRegimeResponse> {
  const cacheKey = "ai4trade:macro";
  const cached = getFromCache<MacroRegimeResponse>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`${AI4TRADE_BASE_URL}/market-intel/macro-signals`, {
      headers: getAuthHeaders(),
      next: { revalidate: 600 },
    });

    if (!res.ok) {
      throw new Error(`ai4trade macro error: ${res.status}`);
    }

    const json = await res.json();
    const signals: MacroSignalItem[] = (json.signals || []).map((s: any) => ({
      id: s.id,
      label: s.label || s.id,
      status: s.status || "neutral",
      value: s.value || 0,
      unit: s.unit || "",
      explanation: s.explanation || "",
      asOf: s.as_of || "",
    }));

    const result: MacroRegimeResponse = {
      available: json.available ?? true,
      verdict: json.verdict || "neutral",
      bullishCount: json.bullish_count || 0,
      totalCount: json.total_count || signals.length,
      summary: json.meta?.summary || "Macro signals are balanced.",
      signals,
      latestPrices: json.meta?.latest_prices || {},
      lastUpdatedAt: json.created_at || new Date().toISOString(),
    };

    setInCache(cacheKey, result, 600); // 10 min cache
    return result;
  } catch (err) {
    console.warn("Error fetching ai4trade macro regime:", err);
    return {
      available: false,
      verdict: "neutral",
      bullishCount: 0,
      totalCount: 0,
      summary: "Servicio de macro-inteligencia temporalmente inaccesible.",
      signals: [],
      lastUpdatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Fetch quantitative intelligence and social sentiment for a given stock symbol
 */
export async function getStockIntel(symbol: string): Promise<StockIntelResponse | null> {
  if (!symbol) return null;
  const cleanSymbol = symbol.trim().toUpperCase().split(".")[0]; // remove exchange suffix if any (e.g. ITX.MC -> ITX)
  const cacheKey = `ai4trade:stock:${cleanSymbol}`;
  const cached = getFromCache<StockIntelResponse>(cacheKey);
  if (cached) return cached;

  try {
    const res = await fetch(`${AI4TRADE_BASE_URL}/market-intel/stocks/${encodeURIComponent(cleanSymbol)}/latest`, {
      headers: getAuthHeaders(),
      next: { revalidate: 900 },
    });

    if (!res.ok) {
      if (res.status === 404) return null;
      throw new Error(`ai4trade stock error: ${res.status}`);
    }

    const json = await res.json();
    if (!json.available && !json.signal) return null;

    let sentimentLabel: "Bullish" | "Bearish" | "Neutral" = "Neutral";
    if (json.signal === "buy" || json.trend_status === "constructive") {
      sentimentLabel = "Bullish";
    } else if (json.signal === "sell" || json.trend_status === "bearish") {
      sentimentLabel = "Bearish";
    }

    const result: StockIntelResponse = {
      available: json.available ?? true,
      symbol: cleanSymbol,
      signal: json.signal,
      signalScore: json.signal_score,
      trendStatus: json.trend_status,
      supportLevels: json.support_levels || [],
      resistanceLevels: json.resistance_levels || [],
      bullishFactors: json.bullish_factors || [],
      riskFactors: json.risk_factors || [],
      summary: json.summary || "",
      sentimentLabel,
    };

    setInCache(cacheKey, result, 900); // 15 min cache
    return result;
  } catch (err) {
    console.warn(`Error fetching stock intel for ${cleanSymbol}:`, err);
    return null;
  }
}

/**
 * Fetch signal feed from top traders/agents
 */
export async function getTopTraderSignals(limit = 10, filterSymbol?: string): Promise<TraderSignalItem[]> {
  const cacheKey = `ai4trade:signals:${limit}:${filterSymbol || "all"}`;
  const cached = getFromCache<TraderSignalItem[]>(cacheKey);
  if (cached) return cached;

  try {
    const url = new URL(`${AI4TRADE_BASE_URL}/signals/feed`);
    url.searchParams.set("limit", limit.toString());
    if (filterSymbol) {
      url.searchParams.set("keyword", filterSymbol.trim().toUpperCase().split(".")[0]);
    }

    const res = await fetch(url.toString(), {
      headers: getAuthHeaders(),
      next: { revalidate: 300 },
    });

    if (!res.ok) throw new Error(`ai4trade signals error: ${res.status}`);

    const json = await res.json();
    const rawSignals = json.signals || [];

    const signals: TraderSignalItem[] = rawSignals.map((item: any) => {
      // Find primary symbol
      const symbol = item.symbol || (item.symbols && item.symbols[0]) || "MKT";
      return {
        id: item.id || item.signal_id,
        agentName: item.agent_name || "Algorithmic Trader",
        messageType: item.message_type || item.signal_type || "strategy",
        market: item.market,
        symbol,
        side: item.side,
        entryPrice: item.entry_price,
        title: item.title,
        content: item.content,
        tags: item.tags,
        createdAt: item.created_at || (item.timestamp ? new Date(item.timestamp * 1000).toISOString() : new Date().toISOString()),
        qualityScore: item.quality_score,
      };
    });

    setInCache(cacheKey, signals, 300); // 5 min cache
    return signals;
  } catch (err) {
    console.warn("Error fetching top trader signals:", err);
    return [];
  }
}
