import { Timeframe, ChartPoint, T212Position, T212Transaction } from "@/types/trading212";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { resolveMarketSymbol } from "./quotes";

export interface CandleItem {
  timestamp: number;
  close: number;
}

const candleCache = new Map<string, { data: CandleItem[]; timestamp: number }>();
const CACHE_TTL_MS = 60 * 1000;

export function clearCandleCache(): void {
  candleCache.clear();
}

export function getRollingTradingDays(daysBack: number): Date[] {
  const now = new Date();
  const tradingDays: Date[] = [];
  for (let i = daysBack; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    d.setHours(0, 0, 0, 0);
    if (d.getDay() !== 0 && d.getDay() !== 6) tradingDays.push(d);
  }
  return tradingDays;
}

// Market candles are useful for a security's price, not sufficient to infer
// past portfolio values from today's holdings.
export async function getRealMarketCandles(rawTicker: string, timeframe: Timeframe): Promise<CandleItem[]> {
  try {
    const ticker = await resolveMarketSymbol(rawTicker);
    const cacheKey = `${ticker}_${timeframe}`;
    const now = Date.now();
    const cached = candleCache.get(cacheKey);
    if (cached && now - cached.timestamp < CACHE_TTL_MS) return cached.data;
    const periods: Record<Timeframe, [string, string]> = {
      D: ["15m", "1d"], W: ["1h", "1mo"], M: ["1d", "3mo"],
      "6M": ["1d", "6mo"], Y: ["1d", "1y"], ALL: ["1d", "5y"],
    };
    const [interval, range] = periods[timeframe];
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${interval}&range=${range}&includePrePost=true`,
      { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }, next: { revalidate: 60 } }
    );
    if (!res.ok) return [];
    const result = (await res.json())?.chart?.result?.[0];
    const timestamps = (result?.timestamp || []) as number[];
    const closes = (result?.indicators?.quote?.[0]?.close || []) as (number | null)[];
    const candles = timestamps.flatMap((timestamp, index) =>
      closes[index] != null && Number.isFinite(closes[index])
        ? [{ timestamp: timestamp * 1000, close: Number(closes[index]!.toFixed(2)) }]
        : []
    );
    if (candles.length) candleCache.set(cacheKey, { data: candles, timestamp: now });
    return candles;
  } catch (error) {
    console.warn(`[Market History] Error obteniendo velas de ${rawTicker}:`, error);
    return [];
  }
}

export async function buildRealPortfolioHistory(
  timeframe: Timeframe,
  positions: T212Position[],
  transactions: T212Transaction[],
  currentTotalValue: number,
  currentInvested: number,
  currentProfit: number
): Promise<ChartPoint[]> {
  if (![currentTotalValue, currentInvested, currentProfit].every(Number.isFinite)) return [];
  if (currentTotalValue <= 0 || currentInvested <= 0) return [];
  const primary = positions.find(p => (p.currentValue ?? 0) > 0);
  if (!primary) return [];
  const candles = await getRealMarketCandles(primary.ticker, timeframe);
  if (candles.length < 2) return [];
  const now = new Date();
  const start = timeframe === "D" ? new Date(candles[candles.length - 1].timestamp).setHours(0, 0, 0, 0)
    : timeframe === "W" ? now.getTime() - 7 * 86400_000
    : timeframe === "M" ? now.getTime() - 31 * 86400_000
    : timeframe === "6M" ? new Date(now.getFullYear(), now.getMonth() - 6, now.getDate()).getTime()
    : timeframe === "Y" ? now.getTime() - 365 * 86400_000
    : 0;
  const flows = transactions.map(tx => ({
    timestamp: Date.parse(tx.dateTime),
    amount: tx.type === "DEPOSIT" ? tx.amount
      : tx.type === "WITHDRAW" || tx.type === "WITHDRAWAL" ? -Math.abs(tx.amount) : 0,
  })).filter(tx => Number.isFinite(tx.timestamp) && Number.isFinite(tx.amount) && tx.amount !== 0);
  const earliestFlowTs = flows.length > 0 ? Math.min(...flows.map(f => f.timestamp)) : now.getTime();
  const useWeeklyAll = timeframe === "ALL" && (now.getTime() - earliestFlowTs) > 540 * 86400_000;
  const bucket = (timestamp: number) => {
    const date = new Date(timestamp);
    if (timeframe === "D") return timestamp;
    if (useWeeklyAll) {
      const weekIdx = Math.floor(timestamp / (7 * 86400_000));
      return `W-${weekIdx}`;
    }
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  };
  const sampled = new Map<string | number, CandleItem>();
  for (const candle of candles) {
    if (candle.timestamp >= start && candle.timestamp <= now.getTime() && candle.close > 0) {
      sampled.set(bucket(candle.timestamp), candle);
    }
  }
  const selected = [...sampled.values()].sort((a, b) => a.timestamp - b.timestamp);
  const lastPrice = selected[selected.length - 1]?.close;
  if (!lastPrice || selected.length < 2) return [];
  const weight = Math.min(1, Math.max(0, (primary.currentValue ?? 0) / currentTotalValue));
  const points: ChartPoint[] = [];
  for (const candle of selected) {
    const invested = flows.reduce((sum, tx) => sum + (tx.timestamp <= candle.timestamp ? tx.amount : 0), 0);
    // No observed account value exists at this timestamp: today's holdings
    // and one security's candles are only a visual approximation.
    if (invested <= 0) continue;
    const totalInvested = Number(invested.toFixed(2));
    const priceChange = candle.close / lastPrice - 1;
    const totalValue = Number((currentTotalValue * (invested / currentInvested) * (1 + priceChange * weight)).toFixed(2));
    const realProfit = Number((totalValue - totalInvested).toFixed(2));
    const date = new Date(candle.timestamp);
    points.push({
      timestamp: candle.timestamp,
      date: timeframe === "D" ? format(date, "HH:mm")
        : timeframe === "ALL" && useWeeklyAll ? format(date, "MMM yy", { locale: es })
        : format(date, "d MMM", { locale: es }),
      fullDate: format(date, "d MMM yyyy, HH:mm", { locale: es }),
      totalValue,
      totalInvested,
      realProfit,
      realProfitPct: Number((realProfit / totalInvested * 100).toFixed(2)),
      estimated: true,
    });
  }
  if (!points.length) return [];
  points.push({
    timestamp: now.getTime(),
    date: timeframe === "D" ? format(now, "HH:mm") : format(now, "d MMM", { locale: es }),
    fullDate: format(now, "d MMM yyyy, HH:mm", { locale: es }),
    totalValue: currentTotalValue,
    totalInvested: currentInvested,
    realProfit: currentProfit,
    realProfitPct: currentInvested > 0 ? (currentProfit / currentInvested) * 100 : 0,
  });
  return points;
}
