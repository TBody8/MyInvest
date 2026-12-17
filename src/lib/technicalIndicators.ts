export interface DailyCandle {
  timestamp: number;
  close: number;
  high?: number;
  low?: number;
}

export interface TechnicalSummary {
  currentPrice: number;
  sma50: number | null;
  sma200: number | null;
  distanceToSma50Pct: number | null;
  distanceToSma200Pct: number | null;
  rsi14: number | null;
  high52w: number | null;
  low52w: number | null;
  drawdownFrom52wHighPct: number | null;
  positionIn52wRangePct: number | null;
  return1mPct: number | null;
  return6mPct: number | null;
  return1yPct: number | null;
  sessionsCount: number;
}

function simpleMovingAverage(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  let sum = 0;
  for (let i = closes.length - period; i < closes.length; i++) {
    sum += closes[i];
  }
  return sum / period;
}

/**
 * Wilder's standard 14-period RSI over daily closes.
 * Returns null if fewer than period + 1 closes are available.
 */
export function calculateRsi(closes: number[], period = 14): number | null {
  if (closes.length < period + 1) return null;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
  }

  if (avgLoss === 0) return avgGain === 0 ? 50 : 100;
  const rs = avgGain / avgLoss;
  return Number((100 - 100 / (1 + rs)).toFixed(1));
}

function periodReturnByDays(candles: DailyCandle[], daysAgo: number): number | null {
  if (candles.length < 2) return null;
  const latest = candles[candles.length - 1];
  const targetTs = latest.timestamp - daysAgo * 86400_000;
  // Require the series to actually span at least 75% of the requested horizon
  if (candles[0].timestamp > latest.timestamp - daysAgo * 0.75 * 86400_000) return null;
  let base = candles[0];
  for (const c of candles) {
    if (c.timestamp <= targetTs) base = c;
    else break;
  }
  if (base.close <= 0) return null;
  return Number((((latest.close - base.close) / base.close) * 100).toFixed(2));
}

export function computeTechnicalSummary(
  rawCandles: DailyCandle[],
  opts?: { fiftyTwoWeekHigh?: number | null; fiftyTwoWeekLow?: number | null },
): TechnicalSummary | null {
  const candles = rawCandles
    .filter((c) => Number.isFinite(c.timestamp) && Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (candles.length < 2) return null;

  const closes = candles.map((c) => c.close);
  const currentPrice = closes[closes.length - 1];
  const sma50 = simpleMovingAverage(closes, 50);
  const sma200 = simpleMovingAverage(closes, 200);
  const rsi14 = calculateRsi(closes, 14);

  const computedHigh = Math.max(...candles.map((c) => (Number.isFinite(c.high) ? (c.high as number) : c.close)));
  const computedLow = Math.min(...candles.map((c) => (Number.isFinite(c.low) ? (c.low as number) : c.close)));
  const high52w =
    opts?.fiftyTwoWeekHigh != null && Number.isFinite(opts.fiftyTwoWeekHigh) && opts.fiftyTwoWeekHigh > 0
      ? Math.max(opts.fiftyTwoWeekHigh, currentPrice)
      : computedHigh;
  const low52w =
    opts?.fiftyTwoWeekLow != null && Number.isFinite(opts.fiftyTwoWeekLow) && opts.fiftyTwoWeekLow > 0
      ? Math.min(opts.fiftyTwoWeekLow, currentPrice)
      : computedLow;

  const drawdownFrom52wHighPct =
    high52w > 0 ? Number((((currentPrice - high52w) / high52w) * 100).toFixed(2)) : null;
  const rangeSpan = high52w - low52w;
  const positionIn52wRangePct =
    rangeSpan > 0
      ? Number(Math.max(0, Math.min(100, ((currentPrice - low52w) / rangeSpan) * 100)).toFixed(1))
      : null;

  return {
    currentPrice,
    sma50: sma50 != null ? Number(sma50.toFixed(2)) : null,
    sma200: sma200 != null ? Number(sma200.toFixed(2)) : null,
    distanceToSma50Pct:
      sma50 != null && sma50 > 0 ? Number((((currentPrice - sma50) / sma50) * 100).toFixed(2)) : null,
    distanceToSma200Pct:
      sma200 != null && sma200 > 0 ? Number((((currentPrice - sma200) / sma200) * 100).toFixed(2)) : null,
    rsi14,
    high52w: Number(high52w.toFixed(2)),
    low52w: Number(low52w.toFixed(2)),
    drawdownFrom52wHighPct,
    positionIn52wRangePct,
    return1mPct: periodReturnByDays(candles, 30),
    return6mPct: periodReturnByDays(candles, 182),
    return1yPct: periodReturnByDays(candles, 360),
    sessionsCount: candles.length,
  };
}

export interface MovingAveragePoint {
  time: number; // Unix seconds (UTCTimestamp for lightweight-charts)
  value: number;
}

/**
 * Simple Moving Average (SMA) series over sorted candles.
 * Input timestamps are in milliseconds; output `time` is in Unix seconds.
 */
export function computeSmaSeries(
  candles: ReadonlyArray<{ timestamp: number; close: number }>,
  period: number,
): MovingAveragePoint[] {
  if (period < 1 || candles.length < period) return [];
  const result: MovingAveragePoint[] = [];
  let windowSum = 0;
  for (let i = 0; i < candles.length; i++) {
    windowSum += candles[i].close;
    if (i >= period) {
      windowSum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push({
        time: Math.floor(candles[i].timestamp / 1000),
        value: Number((windowSum / period).toFixed(4)),
      });
    }
  }
  return result;
}

/**
 * Exponential Moving Average (EMA) series seeded with the initial N-period SMA.
 * Standard TradingView formula: k = 2 / (period + 1).
 */
export function computeEmaSeries(
  candles: ReadonlyArray<{ timestamp: number; close: number }>,
  period: number,
): MovingAveragePoint[] {
  if (period < 1 || candles.length < period) return [];
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += candles[i].close;
  }
  let ema = sum / period;
  const k = 2 / (period + 1);
  const result: MovingAveragePoint[] = [
    {
      time: Math.floor(candles[period - 1].timestamp / 1000),
      value: Number(ema.toFixed(4)),
    },
  ];
  for (let i = period; i < candles.length; i++) {
    ema = candles[i].close * k + ema * (1 - k);
    result.push({
      time: Math.floor(candles[i].timestamp / 1000),
      value: Number(ema.toFixed(4)),
    });
  }
  return result;
}

export interface PivotLevel {
  price: number;
  touches: number;
}

export interface PivotSupportResistance {
  support: PivotLevel | null;
  resistance: PivotLevel | null;
}

export interface TrendlineResult {
  kind: "rising" | "falling";
  touches: number;
  points: MovingAveragePoint[];
}

export interface StrictTrendlines {
  rising: TrendlineResult | null;
  falling: TrendlineResult | null;
}

/**
 * Detecta suelos (soportes) y techos (resistencias) horizontales mediante pivotes
 * fractales reales agrupados en zonas (±1.8%), priorizando toques y cercanía.
 */
export function computePivotSupportResistance(
  rawCandles: ReadonlyArray<{ timestamp: number; high: number; low: number; close: number }>,
): PivotSupportResistance {
  const candles = rawCandles.slice(-180);
  if (candles.length < 25) return { support: null, resistance: null };

  const k = candles.length >= 50 ? 5 : 3;
  const lastClose = candles[candles.length - 1].close;
  if (!Number.isFinite(lastClose) || lastClose <= 0) return { support: null, resistance: null };

  const pivotPrices: Array<{ price: number; index: number }> = [];
  for (let i = k; i < candles.length - k; i++) {
    const curLow = candles[i].low;
    const curHigh = candles[i].high;
    let isSwingLow = true;
    let isSwingHigh = true;
    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (candles[j].low <= curLow) isSwingLow = false;
      if (candles[j].high >= curHigh) isSwingHigh = false;
    }
    if (isSwingLow) pivotPrices.push({ price: curLow, index: i });
    if (isSwingHigh) pivotPrices.push({ price: curHigh, index: i });
  }

  // Agrupar pivotes dentro de una banda de ±1.8%
  const clusters: Array<{ prices: number[]; lastIndex: number }> = [];
  for (const p of pivotPrices) {
    const match = clusters.find((c) => {
      const avg = c.prices.reduce((a, b) => a + b, 0) / c.prices.length;
      return Math.abs(p.price - avg) / avg <= 0.018;
    });
    if (match) {
      match.prices.push(p.price);
      match.lastIndex = Math.max(match.lastIndex, p.index);
    } else {
      clusters.push({ prices: [p.price], lastIndex: p.index });
    }
  }

  let bestSupport: { price: number; touches: number; score: number } | null = null;
  let bestResistance: { price: number; touches: number; score: number } | null = null;

  for (const c of clusters) {
    const avg = c.prices.reduce((a, b) => a + b, 0) / c.prices.length;
    const touches = c.prices.length;
    const recency = c.lastIndex / candles.length; // 0..1

    if (avg < lastClose) {
      const distPct = ((lastClose - avg) / lastClose) * 100;
      if (distPct >= 0.8 && distPct <= 22) {
        const score = touches * 3 + recency * 1.5 - distPct * 0.08;
        if (!bestSupport || score > bestSupport.score) {
          bestSupport = { price: Number(avg.toFixed(2)), touches, score };
        }
      }
    } else if (avg > lastClose) {
      const distPct = ((avg - lastClose) / lastClose) * 100;
      if (distPct >= 0.8 && distPct <= 25) {
        const score = touches * 3 + recency * 1.5 - distPct * 0.08;
        if (!bestResistance || score > bestResistance.score) {
          bestResistance = { price: Number(avg.toFixed(2)), touches, score };
        }
      }
    }
  }

  return {
    support: bestSupport ? { price: bestSupport.price, touches: bestSupport.touches } : null,
    resistance: bestResistance ? { price: bestResistance.price, touches: bestResistance.touches } : null,
  };
}

/**
 * Calcula directrices de tendencia diagonales estrictas (regla de no-perforación):
 * solo traza una directriz si une pivotes estructurales separados (>=15 sesiones)
 * sin atravesar cierres de velas intermedios. Si el activo está lateral/sucio, devuelve null.
 */
export function computeStrictTrendlines(
  rawCandles: ReadonlyArray<{ timestamp: number; high: number; low: number; close: number }>,
): StrictTrendlines {
  const candles = rawCandles.slice(-140);
  const n = candles.length;
  if (n < 35) return { rising: null, falling: null };

  const k = 5;
  const lastClose = candles[n - 1].close;
  const swingLows: number[] = [];
  const swingHighs: number[] = [];

  for (let i = k; i < n - k; i++) {
    let isLow = true;
    let isHigh = true;
    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (candles[j].low <= candles[i].low) isLow = false;
      if (candles[j].high >= candles[i].high) isHigh = false;
    }
    if (isLow) swingLows.push(i);
    if (isHigh) swingHighs.push(i);
  }

  // 1. Directriz alcista (suelo creciente)
  let bestRising: { i: number; slope: number; y0: number; touches: number; score: number } | null = null;
  for (let a = 0; a < swingLows.length; a++) {
    for (let b = a + 1; b < swingLows.length; b++) {
      const i = swingLows[a];
      const j = swingLows[b];
      if (j - i < 15) continue;
      const y0 = candles[i].low;
      const y1 = candles[j].low;
      if (y1 <= y0 * 1.005) continue; // debe tener pendiente alcista real

      const slope = (y1 - y0) / (j - i);
      const yEnd = y0 + slope * (n - 1 - i);
      if (yEnd > lastClose * 1.015 || yEnd < lastClose * 0.78) continue;

      let valid = true;
      let touches = 0;
      for (let t = i; t < n; t++) {
        const y = y0 + slope * (t - i);
        // Regla estricta de no-perforación sobre cierres
        if (candles[t].close < y * 0.992) {
          valid = false;
          break;
        }
        if (Math.abs(candles[t].low - y) / y <= 0.012) {
          touches++;
        }
      }
      if (!valid) continue;
      const span = n - 1 - i;
      if (touches < 3 && span < 35) continue;

      const score = touches * 4 + (j - i) * 0.08 + (j / n) * 2;
      if (!bestRising || score > bestRising.score) {
        bestRising = { i, slope, y0, touches, score };
      }
    }
  }

  // 2. Directriz bajista (techo decreciente)
  let bestFalling: { i: number; slope: number; y0: number; touches: number; score: number } | null = null;
  for (let a = 0; a < swingHighs.length; a++) {
    for (let b = a + 1; b < swingHighs.length; b++) {
      const i = swingHighs[a];
      const j = swingHighs[b];
      if (j - i < 15) continue;
      const y0 = candles[i].high;
      const y1 = candles[j].high;
      if (y1 >= y0 * 0.995) continue; // debe tener pendiente bajista real

      const slope = (y1 - y0) / (j - i);
      const yEnd = y0 + slope * (n - 1 - i);
      if (yEnd < lastClose * 0.985 || yEnd > lastClose * 1.24) continue;

      let valid = true;
      let touches = 0;
      for (let t = i; t < n; t++) {
        const y = y0 + slope * (t - i);
        // Regla estricta de no-perforación sobre cierres
        if (candles[t].close > y * 1.008) {
          valid = false;
          break;
        }
        if (Math.abs(candles[t].high - y) / y <= 0.012) {
          touches++;
        }
      }
      if (!valid) continue;
      const span = n - 1 - i;
      if (touches < 3 && span < 35) continue;

      const score = touches * 4 + (j - i) * 0.08 + (j / n) * 2;
      if (!bestFalling || score > bestFalling.score) {
        bestFalling = { i, slope, y0, touches, score };
      }
    }
  }

  const buildPoints = (line: { i: number; slope: number; y0: number }): MovingAveragePoint[] => {
    const pts: MovingAveragePoint[] = [];
    for (let t = line.i; t < n; t++) {
      pts.push({
        time: Math.floor(candles[t].timestamp / 1000),
        value: Number((line.y0 + line.slope * (t - line.i)).toFixed(4)),
      });
    }
    return pts;
  };

  return {
    rising: bestRising
      ? { kind: "rising", touches: bestRising.touches, points: buildPoints(bestRising) }
      : null,
    falling: bestFalling
      ? { kind: "falling", touches: bestFalling.touches, points: buildPoints(bestFalling) }
      : null,
  };
}
