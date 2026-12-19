import prisma from "@/lib/db";
import { fetchMultipleQuotes, fetchNativeQuote, getEurConversionRate } from "@/lib/quotes";
import { T212Position, T212Transaction, Timeframe, ChartPoint, DashboardData } from "@/types/trading212";
import type { ImportedCashFlow } from "@/lib/revolutCsv";

export const REVOLUT_CASH_FLOWS_KEY = "revolut-cash-flows-v1";
export const REVOLUT_CASH_OVERRIDE_KEY = "revolut-cash-override-v1";

export interface RevolutFreeCashInfo {
  effectiveAmount: number;
  autoAmount: number;
  manualAmount: number | null;
  source: "manual" | "auto" | "none";
}

export async function getRevolutCashOverride(): Promise<number | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: REVOLUT_CASH_OVERRIDE_KEY } });
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.value);
    const amt = typeof parsed?.amount === "number" ? parsed.amount : Number(parsed);
    return Number.isFinite(amt) && amt >= 0 ? Number(amt.toFixed(2)) : null;
  } catch {
    return null;
  }
}

export function computeRevolutAutoFreeCash(
  cashFlows: T212Transaction[],
  trades: DatedRevolutTrade[]
): number {
  if (cashFlows.length === 0) return 0;
  const netCashFlows = cashFlows.reduce((sum, tx) => sum + tx.amount, 0);
  let totalBought = 0;
  let totalSold = 0;
  for (const t of trades) {
    if (t.type === "BUY") totalBought += t.totalEur;
    else if (t.type === "SELL") totalSold += t.totalEur;
  }
  const estimated = netCashFlows - totalBought + totalSold;
  return estimated > 0.01 ? Number(estimated.toFixed(2)) : 0;
}

export async function getRevolutFreeCash(
  prefetchedCashFlows?: T212Transaction[],
  prefetchedTrades?: DatedRevolutTrade[]
): Promise<RevolutFreeCashInfo> {
  const [cashFlows, trades, manualAmount] = await Promise.all([
    prefetchedCashFlows ? Promise.resolve(prefetchedCashFlows) : getRevolutCashFlows(),
    prefetchedTrades ? Promise.resolve(prefetchedTrades) : getRevolutTrades().then((r) => r.trades),
    getRevolutCashOverride(),
  ]);
  const autoAmount = computeRevolutAutoFreeCash(cashFlows, trades);
  if (manualAmount !== null) {
    return {
      effectiveAmount: manualAmount,
      autoAmount,
      manualAmount,
      source: "manual",
    };
  }
  return {
    effectiveAmount: autoAmount,
    autoAmount,
    manualAmount: null,
    source: cashFlows.length > 0 ? "auto" : "none",
  };
}

export async function getRevolutCashFlows(): Promise<T212Transaction[]> {
  const row = await prisma.appSetting.findUnique({ where: { key: REVOLUT_CASH_FLOWS_KEY } });
  if (!row) return [];
  try {
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return (parsed as ImportedCashFlow[])
      .filter(f => f && typeof f.id === "string" && typeof f.dateTime === "string" && Number.isFinite(f.amountEur))
      .map(f => ({
        id: f.id,
        dateTime: f.dateTime,
        type: f.type,
        amount: f.amountEur,
        currency: f.currency || "EUR",
        broker: "REVOLUT" as const,
      }))
      .sort((a, b) => Date.parse(b.dateTime) - Date.parse(a.dateTime));
  } catch {
    return [];
  }
}
import { getRealMarketCandles, getRollingTradingDays, CandleItem } from "@/lib/marketHistory";
import { addPurchase, datedTradesFromLedger, DatedRevolutTrade, readLedger, PurchaseInput, PurchaseValidationError, validatePurchase } from "./revolutAccounting";
import { formatEur } from "@/lib/utils";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { randomUUID } from "crypto";
import { dailyWindowDays, sixMonthsAgo } from "./chartPeriods";

export async function getRevolutTrades(pricedTickers?: Set<string>): Promise<{ trades: DatedRevolutTrade[]; undatedBaselineEur: number }> {
  const positions = await prisma.revolutPosition.findMany({ select: { ticker: true, quantity: true, averagePrice: true, notes: true } });
  const trades: DatedRevolutTrade[] = [];
  let undatedBaselineEur = 0;
  for (const position of positions) {
    if (pricedTickers && !pricedTickers.has(position.ticker)) continue;
    const ledger = readLedger(position);
    // Imported statements include their own complete history; legacy positions
    // without dated trades retain their initial, undated EUR cost basis.
    if (!ledger.importedTrades?.length) undatedBaselineEur += ledger.baseline.costEur;
    trades.push(...datedTradesFromLedger(position.ticker, ledger));
  }
  if (!pricedTickers) {
    // A full sale removes RevolutPosition; its imported ledger is retained
    // separately. A later reopening must not erase those historical sales.
    const closed = await prisma.appSetting.findMany({
      where: { key: { startsWith: "revolut-closed:" } },
      orderBy: { updatedAt: "desc" },
    });
    const keyOf = (t: DatedRevolutTrade) => `${t.ticker}|${t.timestamp}|${t.type}|${t.totalEur}`;
    const counts = new Map<string, number>();
    for (const trade of trades) {
      const key = keyOf(trade);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    for (const row of closed) {
      const ticker = row.key.slice(row.key.lastIndexOf(":") + 1);
      if (!ticker) continue;
      const seenInStatement = new Map<string, number>();
      for (const trade of datedTradesFromLedger(ticker, readLedger({ quantity: 0, averagePrice: 0, notes: row.value }))) {
        const key = keyOf(trade);
        const occurrence = (seenInStatement.get(key) || 0) + 1;
        seenInStatement.set(key, occurrence);
        if (occurrence <= (counts.get(key) || 0)) continue;
        counts.set(key, occurrence);
        trades.push(trade);
      }
    }
  }
  trades.sort((a, b) => a.timestamp - b.timestamp);
  return { trades, undatedBaselineEur };
}

function getRevolutInvestedUpTo(trades: DatedRevolutTrade[], cutoffMs: number, totalCost: number, undatedBaselineEur: number): number {
  const buys = trades.filter(t => t.type === "BUY");
  if (buys.length === 0) return totalCost;
  const lastTradeTime = buys[buys.length - 1].timestamp;
  // Si la fecha de corte es posterior al último hito de compra del extracto, el capital invertido es el coste real actual
  if (cutoffMs >= lastTradeTime) {
    return totalCost;
  }
  let invested = undatedBaselineEur;
  for (const t of buys) {
    if (t.timestamp <= cutoffMs) {
      invested += t.totalEur;
    }
  }
  return Number(Math.min(totalCost, invested).toFixed(2));
}

export async function getRevolutPositions(
  unpriced: NonNullable<DashboardData["unpricedPositions"]> = []
): Promise<T212Position[]> {
  const positions = await prisma.revolutPosition.findMany({ orderBy: { ticker: "asc" } });
  const quotes = await fetchMultipleQuotes(positions.map(p => p.ticker));
  const result = positions.flatMap(p => {
    const quote = quotes.get(p.ticker.toUpperCase());
    if (!quote) {
      unpriced.push({ ticker: p.ticker, name: p.name || p.ticker, quantity: p.quantity,
        totalCost: p.quantity * p.averagePrice, ...readLedger(p).instrument });
      return [];
    }
    const totalCost = p.quantity * p.averagePrice;
    const currentValue = p.quantity * quote.price;
    const ledger = readLedger(p);
    const dates = ledger.baseline.quantity === 0 && !ledger.corrections?.length ? ledger.purchases.map(x => x.date).sort() : [];
    return [{ ticker: p.ticker, name: p.name || quote.name, quantity: p.quantity,
      averagePrice: p.averagePrice, currentPrice: quote.price, nativeCurrentPrice: quote.nativePrice, priceCurrency: quote.nativeCurrency, totalCost, currentValue,
      ppl: currentValue - totalCost, returnPct: totalCost > 0 ? (currentValue / totalCost - 1) * 100 : 0,
      dailyChangePct: quote.changePct, initialFillDate: dates[0], broker: "REVOLUT" as const }];
  });
  const total = result.reduce((sum, p) => sum + p.currentValue, 0);
  return result.map(p => ({ ...p, weightPct: total > 0 ? p.currentValue / total * 100 : 0 }));
}

export async function saveRevolutPosition(raw: PurchaseInput): Promise<{ newQuantity: number; newAveragePrice: number }> {
  const input = validatePurchase({ ...raw });
  const quote = input.isEdit ? null : await fetchNativeQuote(input.ticker);
  if (quote && quote.currency !== input.currency) throw new PurchaseValidationError(`La cotización seleccionada utiliza ${quote.currency}`);
  const rate = input.currency === "EUR" ? 1 : await getEurConversionRate(input.currency, input.fillDate);
  const purchasePrice = input.averagePrice * rate;
  // Serialize the read/modify/write in SQLite; network requests stay outside the
  // transaction. Retry transient conflicts from a fresh database read.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const existing = await tx.revolutPosition.findUnique({ where: { ticker: input.ticker } });
        if (input.isEdit && !existing) throw new PurchaseValidationError("La posición que intentas editar ya no existe");
        const ledger = readLedger(existing || { quantity: 0, averagePrice: 0 });
        if (input.requestId && ledger.purchases.some(p => p.id === input.requestId)) {
          return { newQuantity: existing!.quantity, newAveragePrice: existing!.averagePrice };
        }
        const next = input.isEdit ? { quantity: input.quantity, averagePrice: input.averagePrice }
          : addPurchase(existing?.quantity || 0, existing?.averagePrice || 0, input.quantity, purchasePrice);
        if (input.isEdit) {
          // A position correction cannot invent the dates of its constituent trades.
          ledger.corrections = [...(ledger.corrections || []), { date: new Date().toISOString(), quantity: next.quantity, averagePrice: next.averagePrice }];
        } else {
          ledger.purchases.push({ id: input.requestId || randomUUID(), date: input.fillDate,
            quantity: input.quantity, price: input.averagePrice, currency: input.currency,
            eurPerUnit: rate, costEur: input.quantity * purchasePrice });
        }
        await tx.revolutPosition.upsert({ where: { ticker: input.ticker },
          create: { ticker: input.ticker, ...next, name: input.name || quote?.name || input.ticker, notes: JSON.stringify(ledger) },
          update: { ...next, name: input.name || existing?.name || quote?.name, notes: JSON.stringify(ledger) } });
        return { newQuantity: next.quantity, newAveragePrice: next.averagePrice };
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (attempt === 4 || !["P2034", "P2028", "P1008", "P2002"].includes(code || "")) throw error;
    }
  }
  throw new Error("No se pudo guardar la compra; vuelve a intentarlo");
}

export async function deleteRevolutPosition(ticker: string): Promise<void> {
  await prisma.revolutPosition.delete({ where: { ticker: ticker.trim().toUpperCase() } });
}

export async function getRevolutChartPoints(
  timeframe: Timeframe,
  totalValue: number,
  totalCost: number,
  positions: T212Position[] = [],
  trades: DatedRevolutTrade[] = [],
  undatedBaselineEur = 0
): Promise<ChartPoint[]> {
  const points: ChartPoint[] = [];
  const now = new Date();

  // 1. Si no hay fondos ni posiciones en Revolut: línea plana en 0.00 €
  if (totalValue === 0 && totalCost === 0) {
    const tradingDays = getRollingTradingDays(dailyWindowDays(timeframe, now));
    for (const d of tradingDays) {
      points.push({
        timestamp: d.getTime(),
        date: format(d, "d MMM", { locale: es }),
        fullDate: `${format(d, "EEEE, d 'de' MMMM", { locale: es })} (Sin fondos en Revolut)`,
        realProfit: 0.0,
        realProfitPct: 0.0,
        totalValue: 0.0,
        totalInvested: 0.0,
      });
    }
    return points;
  }

  const firstTradeTime = undatedBaselineEur > 0 ? 0 : trades.find(t => t.type === "BUY")?.timestamp || 0;

  // Activo representativo de Revolut con alta liquidez (NVDA o primer holding)
  const primaryHolding = positions.find((p) => p.ticker === "NVDA") || positions[0];
  const realCandles = primaryHolding?.ticker
    ? await getRealMarketCandles(primaryHolding.ticker, timeframe)
    : [];
  const lastCandlePrice = realCandles.length > 0 ? realCandles[realCandles.length - 1].close : 0;

  const primaryWeight = totalValue > 0 && primaryHolding?.currentValue
    ? Math.max(0.1, Math.min(1.0, primaryHolding.currentValue / totalValue))
    : 0.2;

  // 1D: Ventana de trading activa en alta definición de la última sesión
  if (timeframe === "D") {
    const latestTs = realCandles[realCandles.length - 1]?.timestamp;
    const latestDate = latestTs ? new Date(latestTs) : now;
    const sessionCandles = realCandles.filter((c) => {
      const d = new Date(c.timestamp);
      return (
        d.getDate() === latestDate.getDate() &&
        d.getMonth() === latestDate.getMonth() &&
        d.getFullYear() === latestDate.getFullYear()
      );
    });

    const candlesToUse = sessionCandles.length > 0 ? sessionCandles : realCandles;
    const sampleCount = Math.min(32, Math.max(16, candlesToUse.length));
    const step = Math.max(1, Math.floor(candlesToUse.length / sampleCount));
    const sampledCandles: CandleItem[] = [];

    for (let i = 0; i < candlesToUse.length; i += step) {
      sampledCandles.push(candlesToUse[i]);
    }
    if (candlesToUse.length > 0 && sampledCandles[sampledCandles.length - 1] !== candlesToUse[candlesToUse.length - 1]) {
      sampledCandles.push(candlesToUse[candlesToUse.length - 1]);
    }
    const sessionDate = `${latestDate.getFullYear()}-${String(latestDate.getMonth() + 1).padStart(2, "0")}-${String(latestDate.getDate()).padStart(2, "0")}`;
    const sessionBuys = trades.filter(t => t.type === "BUY" && t.date === sessionDate);

    for (let i = 0; i < sampledCandles.length; i++) {
      const candle = sampledCandles[i];
      const ptDate = new Date(candle.timestamp);
      const hourStr = `${String(ptDate.getHours()).padStart(2, "0")}:${String(ptDate.getMinutes()).padStart(2, "0")}`;
      const isToday = ptDate.getDate() === now.getDate() && ptDate.getMonth() === now.getMonth();
      const fullDate = `${isToday ? "Hoy" : format(ptDate, "d MMM", { locale: es })}, ${hourStr}`;

      const isLast = i === sampledCandles.length - 1;
      let val = totalValue;
      if (!isLast && lastCandlePrice > 0) {
        const singleStockReturn = (candle.close - lastCandlePrice) / lastCandlePrice;
        val = Number((totalValue * (1 + singleStockReturn * primaryWeight)).toFixed(2));
      }

      const prof = isLast ? Number((totalValue - totalCost).toFixed(2)) : Number((val - totalCost).toFixed(2));
      const profPct = totalCost > 0 ? Number(((prof / totalCost) * 100).toFixed(2)) : 0;

      points.push({
        timestamp: candle.timestamp,
        date: hourStr,
        fullDate,
        realProfit: prof,
        realProfitPct: profPct,
        totalValue: isLast ? totalValue : val,
        totalInvested: Number(totalCost.toFixed(2)),
        ...(i === 0 && sessionBuys.length > 0 ? { tradeEvent: {
          type: "BUY" as const,
          label: `Compra ${Array.from(new Set(sessionBuys.map(t => t.ticker))).join(", ")}: +${formatEur(sessionBuys.reduce((sum, t) => sum + t.totalEur, 0))}`,
        } } : {}),
      });
    }

    // When the latest market session is earlier than today's purchase (e.g.
    // weekend/holiday), add a real "today" point instead of dating the marker
    // on the previous session.
    const todayBuys = trades.filter(t => t.type === "BUY" && t.date === format(now, "yyyy-MM-dd"));
    if ((points.length === 0 || sessionDate !== format(now, "yyyy-MM-dd")) && todayBuys.length > 0) {
      const profit = Number((totalValue - totalCost).toFixed(2));
      points.push({
        timestamp: now.getTime(),
        date: "Hoy",
        fullDate: format(now, "EEEE, d 'de' MMMM", { locale: es }),
        realProfit: profit,
        realProfitPct: totalCost > 0 ? Number((profit / totalCost * 100).toFixed(2)) : 0,
        totalValue: Number(totalValue.toFixed(2)),
        totalInvested: Number(totalCost.toFixed(2)),
        tradeEvent: { type: "BUY",
          label: `Compra ${Array.from(new Set(todayBuys.map(t => t.ticker))).join(", ")}: +${formatEur(todayBuys.reduce((sum, t) => sum + t.totalEur, 0))}` },
      });
    }

    return points;
  }

  // 1S, 1M, 6M, 1A (y TODO mientras el histórico sea <= 18 meses): días hábiles con detalle diario
  const spanDays = firstTradeTime > 0
    ? Math.ceil((now.getTime() - firstTradeTime) / 86400_000)
    : 365;
  const useDailyForAll = timeframe === "ALL" && spanDays <= 540;

  if (timeframe === "W" || timeframe === "M" || timeframe === "6M" || timeframe === "Y" || useDailyForAll) {
    const daysCount = useDailyForAll ? Math.max(30, spanDays + 7) : dailyWindowDays(timeframe, now);
    const tradingDays = getRollingTradingDays(daysCount)
      .filter(d => timeframe !== "6M" || d >= sixMonthsAgo(now));
    // Only a dated market close can support an estimated historical valuation.
    // Missing quotes must not be turned into zero profit (which creates spikes).
    const closesByDay = new Map<string, number>();
    for (const candle of realCandles) {
      if (Number.isFinite(candle.close) && candle.close > 0 && candle.timestamp <= now.getTime()) {
        closesByDay.set(format(new Date(candle.timestamp), "yyyy-MM-dd"), candle.close);
      }
    }
    if (!closesByDay.size || lastCandlePrice <= 0) return [];
    // A manually recorded purchase can be dated on a non-trading day.
    const firstDay = tradingDays[0]
      ? new Date(tradingDays[0].getFullYear(), tradingDays[0].getMonth(), tradingDays[0].getDate()).getTime()
      : 0;
    const lastDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const visibleDates = new Map(tradingDays.map(day => [format(day, "yyyy-MM-dd"), day]));
    for (const trade of trades) {
      if (trade.timestamp >= firstDay && trade.timestamp <= lastDay && !visibleDates.has(trade.date)) {
        visibleDates.set(trade.date, new Date(trade.timestamp));
      }
    }
    const chartDays = Array.from(visibleDates.values()).sort((a, b) => a.getTime() - b.getTime());

    for (let i = 0; i < chartDays.length; i++) {
      const ptDate = chartDays[i];
      const isRealToday =
        ptDate.getDate() === now.getDate() &&
        ptDate.getMonth() === now.getMonth() &&
        ptDate.getFullYear() === now.getFullYear();

      const dateLabel = isRealToday ? "Hoy" : format(ptDate, "d MMM", { locale: es });
      const fullDate = format(ptDate, "EEEE, d 'de' MMMM", { locale: es });
      const dayEndMs = new Date(ptDate.getFullYear(), ptDate.getMonth(), ptDate.getDate(), 23, 59, 59).getTime();

      if (firstTradeTime > 0 && dayEndMs < firstTradeTime) {
        points.push({
          timestamp: ptDate.getTime(),
          date: dateLabel,
          fullDate: `${fullDate} (Sin fondos en Revolut)`,
          realProfit: 0.0,
          realProfitPct: 0.0,
          totalValue: 0.0,
          totalInvested: 0.0,
        });
        continue;
      }

      const investedAtDay = getRevolutInvestedUpTo(trades, dayEndMs, totalCost, undatedBaselineEur);
      const closePrice = closesByDay.get(format(ptDate, "yyyy-MM-dd"));
      if (closePrice === undefined) continue;
      const returnPct = (closePrice - lastCandlePrice) / lastCandlePrice;
      const baseCap = investedAtDay > 0 ? (investedAtDay / (totalCost || 1)) * totalValue : 0;
      const val = Number((baseCap * (1 + returnPct * primaryWeight)).toFixed(2));
      const prof = Number((val - investedAtDay).toFixed(2));

      // Detectar operaciones en este día concreto
      let tradeEvent: { type: "BUY" | "SELL"; label: string } | undefined = undefined;
      const dayStartMs = new Date(ptDate.getFullYear(), ptDate.getMonth(), ptDate.getDate(), 0, 0, 0).getTime();
      const buysToday = trades.filter((t) => t.type === "BUY" && t.timestamp >= dayStartMs && t.timestamp <= dayEndMs);

      if (buysToday.length > 0) {
        const tickers = Array.from(new Set(buysToday.map((t) => t.ticker))).join(", ");
        const sumEur = buysToday.reduce((acc, t) => acc + t.totalEur, 0);
        tradeEvent = { type: "BUY", label: `Compra ${tickers}: +${formatEur(sumEur)}` };
      }

      const finalInv = investedAtDay;
      const finalProfPct = finalInv > 0 ? Number(((prof / finalInv) * 100).toFixed(2)) : 0;

      points.push({
        timestamp: ptDate.getTime(),
        date: dateLabel,
        fullDate,
        realProfit: prof,
        realProfitPct: finalProfPct,
        totalValue: val,
        totalInvested: Number(finalInv.toFixed(2)),
        tradeEvent,
      });
    }

    return points;
  }

  // 1A & ALL: Meses calendario
  const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
  const monthFullNames = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
  ];

  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const firstDate = firstTradeTime > 0 ? new Date(firstTradeTime) : now;
  const startYear = timeframe === "ALL" ? firstDate.getFullYear() : currentYear;
  const startMonth = timeframe === "ALL" ? Math.max(0, firstDate.getMonth() - 1) : 0;

  for (let y = startYear; y <= currentYear; y++) {
    const endM = y === currentYear ? currentMonth : 11;
    const initialM = y === startYear ? startMonth : 0;

    for (let m = initialM; m <= endM; m++) {
      const monthEndMs = new Date(y, m + 1, 0, 23, 59, 59).getTime();
      const label = timeframe === "ALL" ? `${monthNames[m]} '${String(y).slice(2)}` : monthNames[m];
      const fullLabel = `${monthFullNames[m]} ${y}`;

      if (firstTradeTime > 0 && monthEndMs < firstTradeTime) {
        points.push({
          timestamp: new Date(y, m, 1).getTime(),
          date: label,
          fullDate: `${fullLabel} (Sin fondos en Revolut)`,
          realProfit: 0.0,
          realProfitPct: 0.0,
          totalValue: 0.0,
          totalInvested: 0.0,
        });
        continue;
      }

      const isCurrentMonth = y === currentYear && m === currentMonth;
      const investedAtMonth = isCurrentMonth ? totalCost : getRevolutInvestedUpTo(trades, monthEndMs, totalCost, undatedBaselineEur);
      const val = isCurrentMonth ? totalValue : investedAtMonth;
      const prof = isCurrentMonth ? Number((totalValue - totalCost).toFixed(2)) : 0;
      const profPct = investedAtMonth > 0 ? Number(((prof / investedAtMonth) * 100).toFixed(2)) : 0;

      let tradeEvent: { type: "BUY" | "SELL"; label: string } | undefined = undefined;
      const monthStartMs = new Date(y, m, 1, 0, 0, 0).getTime();
      const monthBuys = trades.filter((t) => t.type === "BUY" && t.timestamp >= monthStartMs && t.timestamp <= monthEndMs);

      if (monthBuys.length > 0) {
        const tickers = Array.from(new Set(monthBuys.map((t) => t.ticker))).join(", ");
        const sumEur = monthBuys.reduce((acc, t) => acc + t.totalEur, 0);
        tradeEvent = { type: "BUY", label: `Compra ${tickers}: +${formatEur(sumEur)}` };
      }

      points.push({
        timestamp: new Date(y, m, 15).getTime(),
        date: label,
        fullDate: fullLabel,
        realProfit: Number(prof.toFixed(2)),
        realProfitPct: profPct,
        totalValue: Number(val.toFixed(2)),
        totalInvested: Number(investedAtMonth.toFixed(2)),
        tradeEvent,
      });
    }
  }

  return points;
}
