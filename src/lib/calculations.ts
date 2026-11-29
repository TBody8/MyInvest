import {
  T212Position,
  PortfolioMetrics,
  ChartPoint,
  HeatmapMonth,
} from "@/types/trading212";

/**
 * Calcula el beneficio real neto:
 * totalValue (valor cartera) - depósitos netos invertidos
 */
export function calculateRealProfit(params: {
  totalValue: number;
  totalInvested: number;
}): { realProfit: number; realProfitPct: number } {
  const { totalValue, totalInvested } = params;
  
  const baseCost = totalInvested > 0 ? totalInvested : totalValue;
  const realProfit = totalValue - baseCost;
  const realProfitPct = baseCost > 0 ? (realProfit / baseCost) * 100 : 0;

  return {
    realProfit,
    realProfitPct,
  };
}

/**
 * Calcula el Time-Weighted Return (TWR) basado en subperíodos entre transacciones
 */
export function calculateTwr(snapshots: Array<{
  date: Date;
  totalValue: number;
  cashFlow?: number;
}>): number {
  if (snapshots.length < 2) return 0;

  let compoundReturn = 1.0;

  for (let i = 1; i < snapshots.length; i++) {
    const prev = snapshots[i - 1];
    const curr = snapshots[i];
    const cashFlow = curr.cashFlow || 0;

    const startValue = prev.totalValue;
    const endValueBeforeCashflow = curr.totalValue - cashFlow;

    if (startValue > 0) {
      const subperiodReturn = (endValueBeforeCashflow - startValue) / startValue;
      const clampedReturn = Math.max(-0.95, Math.min(2.0, subperiodReturn));
      compoundReturn *= (1 + clampedReturn);
    }
  }

  return (compoundReturn - 1) * 100;
}

/**
 * Calcula métricas analíticas del portfolio
 */
export function computePortfolioMetrics(
  positions: T212Position[],
  totalPortfolioValue: number,
  chartHistory: ChartPoint[],
  benchmarkReturn?: number | null
): PortfolioMetrics {
  let maxWeight = 0;
  let maxTicker = "";

  for (const p of positions) {
    const val = p.currentValue ?? ((p.currentPrice || 0) * (p.quantity || 0));
    const weightPct = totalPortfolioValue > 0 ? Math.min(100, (val / totalPortfolioValue) * 100) : 0;

    if (weightPct > maxWeight) {
      maxWeight = weightPct;
      maxTicker = p.ticker;
    }
  }

  // Rentabilidad real acumulada del portfolio actual
  const lastPoint = chartHistory.length > 0 ? chartHistory[chartHistory.length - 1] : undefined;
  const myReturn = (lastPoint && lastPoint.totalInvested > 0)
    ? Number((((lastPoint.totalValue - lastPoint.totalInvested) / lastPoint.totalInvested) * 100).toFixed(2))
    : 0;

  // Comparativa con S&P 500 (benchmark real sobre el horizonte del portfolio)
  const hasInvestments = totalPortfolioValue > 0 && positions.length > 0;
  let sp500Comparison: number | null = null;
  if (hasInvestments && benchmarkReturn != null) {
    sp500Comparison = Number((myReturn - benchmarkReturn).toFixed(2));
  }

  return {
    twr: Number(myReturn.toFixed(2)),
    sp500Comparison,
    maxConcentration: {
      ticker: hasInvestments ? (maxTicker || "N/A") : "N/A",
      weightPct: hasInvestments ? Number(maxWeight.toFixed(1)) : 0.0,
      isAlert: maxWeight > 25,
    },
  };
}

const sp500Cache = new Map<string, { returnPct: number; timestamp: number }>();
const SP500_TTL = 15 * 60 * 1000;

export async function fetchSp500PeriodReturn(startDate?: Date | string | number): Promise<number | null> {
  const now = Date.now();
  const startMs = startDate != null ? new Date(startDate).getTime() : now - 30 * 86400 * 1000;
  if (!Number.isFinite(startMs) || startMs >= now - 3600_000) return null;

  const cacheKey = new Date(startMs).toISOString().slice(0, 10);
  const cached = sp500Cache.get(cacheKey);
  if (cached && now - cached.timestamp < SP500_TTL) {
    return cached.returnPct;
  }

  try {
    // 5-day buffer before startDate to always capture the nearest trading close on weekends/holidays
    const period1 = Math.floor((startMs - 5 * 86400 * 1000) / 1000);
    const period2 = Math.floor(now / 1000);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?interval=1d&period1=${period1}&period2=${period2}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const result = json?.chart?.result?.[0];
    const timestamps = (result?.timestamp || []) as number[];
    const closes = (result?.indicators?.quote?.[0]?.close || []) as (number | null)[];

    const pairs: Array<{ ts: number; close: number }> = [];
    for (let i = 0; i < timestamps.length; i++) {
      const c = closes[i];
      if (typeof c === "number" && Number.isFinite(c) && c > 0) {
        pairs.push({ ts: timestamps[i] * 1000, close: c });
      }
    }
    if (pairs.length < 2) return null;

    // Pick first trading close on or after startMs; if startMs is after last bar, fall back to prior close
    let startPair = pairs.find((p) => p.ts >= startMs);
    if (!startPair) {
      startPair = pairs[pairs.length - 2];
    }
    const lastPair = pairs[pairs.length - 1];
    if (!startPair || startPair.close <= 0) return null;

    const returnPct = Number((((lastPair.close - startPair.close) / startPair.close) * 100).toFixed(2));
    sp500Cache.set(cacheKey, { returnPct, timestamp: now });
    return returnPct;
  } catch {
    return null;
  }
}

/**
 * Calcula la matriz de rendimiento mensual ajustada a flujos de caja (TWR mensual)
 * a partir de una serie cronológica de ChartPoints (observada o estimada).
 */
export function computeMonthlyHeatmapFromPoints(points: ChartPoint[]): HeatmapMonth[] {
  const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const active = points
    .filter((p): p is ChartPoint & { timestamp: number } =>
      typeof p.timestamp === "number" && Number.isFinite(p.timestamp) && p.totalInvested > 0 && p.totalValue > 0
    )
    .sort((a, b) => a.timestamp - b.timestamp);

  if (active.length < 2) return [];

  // Group points by YYYY-MM preserving chronological order
  const buckets = new Map<string, { year: number; month: number; pts: Array<ChartPoint & { timestamp: number }> }>();
  for (const pt of active) {
    const d = new Date(pt.timestamp);
    const year = d.getFullYear();
    const month = d.getMonth();
    const key = `${year}-${month}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { year, month, pts: [] };
      buckets.set(key, bucket);
    }
    bucket.pts.push(pt);
  }

  const ordered = Array.from(buckets.values()).sort((a, b) => a.year - b.year || a.month - b.month);
  const result: HeatmapMonth[] = [];
  let prevMonthEnd: (ChartPoint & { timestamp: number }) | null = null;

  for (const { year, month, pts } of ordered) {
    const series: Array<ChartPoint & { timestamp: number }> = prevMonthEnd ? [prevMonthEnd, ...pts] : pts;
    const first = series[0];
    const last = series[series.length - 1];

    // Flow-adjusted profit in EUR for the month (deposits cancel out in realProfit = totalValue - totalInvested)
    const profitEuro = prevMonthEnd
      ? Number((last.realProfit - prevMonthEnd.realProfit).toFixed(2))
      : Number(last.realProfit.toFixed(2));

    // Flow-adjusted monthly TWR across sub-intervals
    let compound = 1.0;
    if (series.length >= 2) {
      for (let i = 1; i < series.length; i++) {
        const prev = series[i - 1];
        const curr = series[i];
        const cashFlow = curr.totalInvested - prev.totalInvested;
        const startVal = prev.totalValue;
        const endBeforeFlow = curr.totalValue - cashFlow;
        if (startVal > 0) {
          const r = (endBeforeFlow - startVal) / startVal;
          const clamped = Math.max(-0.95, Math.min(3.0, r));
          compound *= (1 + clamped);
        }
      }
    } else if (first.totalInvested > 0) {
      compound = 1 + profitEuro / first.totalInvested;
    }

    const returnPct = Number(((compound - 1) * 100).toFixed(1));
    result.push({
      year,
      month,
      monthName: monthNames[month],
      returnPct,
      profitEuro,
    });
    prevMonthEnd = last;
  }

  return result;
}

/**
 * Calcula la matriz del Heatmap mensual de rendimiento (100% veraz con datos reales)
 */
export function generateMonthlyHeatmap(
  snapshots: Array<{ date: Date | string; totalValue: number; realProfit: number }>
): HeatmapMonth[] {
  const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const now = new Date();
  const currentYear = now.getFullYear();

  // Filtrar snapshots válidos con fecha y actividad real
  const validSnapshots = snapshots
    .map((s) => ({ ...s, parsedDate: new Date(s.date) }))
    .filter((s) => !isNaN(s.parsedDate.getTime()) && (s.totalValue > 0 || Math.abs(s.realProfit) > 0));

  // Determinar fecha del primer movimiento real (octubre 2026)
  const firstActiveDate = validSnapshots.length > 0
    ? validSnapshots[0].parsedDate
    : new Date("2026-10-26T09:00:00Z");

  const startYear = firstActiveDate.getFullYear();
  const result: HeatmapMonth[] = [];

  // Solo generar los años en los que la cuenta ha existido realmente (sin inventar 2025)
  for (let year = startYear; year <= currentYear; year++) {
    for (let month = 0; month < 12; month++) {
      if (year === currentYear && month > now.getMonth()) {
        continue; // Meses futuros no se muestran
      }

      // Si el mes es anterior a la apertura de la cuenta (antes de octubre 2026)
      const isBeforeAccountCreation =
        year < firstActiveDate.getFullYear() ||
        (year === firstActiveDate.getFullYear() && month < firstActiveDate.getMonth());

      if (isBeforeAccountCreation) {
        result.push({
          year,
          month,
          monthName: monthNames[month],
          returnPct: 0.0,
          profitEuro: 0.0,
        });
        continue;
      }

      // Meses con actividad: calcular rendimiento real
      const monthRecords = validSnapshots.filter(
        (s) => s.parsedDate.getFullYear() === year && s.parsedDate.getMonth() === month
      );

      if (monthRecords.length >= 2) {
        const first = monthRecords[0];
        const last = monthRecords[monthRecords.length - 1];
        const profitEuro = Number((last.realProfit - first.realProfit).toFixed(2));
        const returnPct = first.totalValue > 0 ? Number(((profitEuro / first.totalValue) * 100).toFixed(1)) : 0;

        result.push({
          year,
          month,
          monthName: monthNames[month],
          returnPct,
          profitEuro,
        });
      } else if (monthRecords.length === 1) {
        const item = monthRecords[0];
        const profitEuro = Number(item.realProfit.toFixed(2));
        const returnPct = item.totalValue > 0 ? Number(((profitEuro / item.totalValue) * 100).toFixed(1)) : 0;

        result.push({
          year,
          month,
          monthName: monthNames[month],
          returnPct,
          profitEuro,
        });
      } else {
        result.push({
          year,
          month,
          monthName: monthNames[month],
          returnPct: 0.0,
          profitEuro: 0.0,
        });
      }
    }
  }

  return result;
}
