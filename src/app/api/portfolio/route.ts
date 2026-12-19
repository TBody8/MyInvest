import { NextRequest, NextResponse } from "next/server";
import {
  getAccountSummary,
  getPositions,
  getCashTransactions,
  getOrderEvents,
  clearApiCache,
} from "@/lib/trading212";
import {
  calculateRealProfit,
  computePortfolioMetrics,
  fetchSp500PeriodReturn,
  computeMonthlyHeatmapFromPoints,
} from "@/lib/calculations";
import { buildRealPortfolioHistory, clearCandleCache } from "@/lib/marketHistory";
import { getRevolutPositions, getRevolutChartPoints, getRevolutTrades, getRevolutCashFlows, getRevolutFreeCash, type RevolutFreeCashInfo } from "@/lib/revolut";
import { clearQuoteCache, getLiveEurUsdRate } from "@/lib/quotes";
import {
  calculatePortfolioDiversification,
  calculatePreciseTWR,
  calculateMaxDrawdown,
  getUpcomingEarnings,
} from "@/lib/analytics";
import {
  recordObservation,
  getObservations,
  observedChart,
  countDistinctObservationDays,
  countDistinctObservationMonths,
} from "@/lib/observedHistory";
import { DashboardData, Timeframe, ChartPoint, ChartEvent, BrokerFilter, T212Position, T212Transaction, PortfolioMetrics } from "@/types/trading212";
import type { DatedRevolutTrade } from "@/lib/revolutAccounting";
import { buildTradeActivity } from "@/lib/tradeActivity";
import { attachChartEvents } from "@/lib/chartEvents";
import { capitalWeight } from "@/lib/capitalWeight";

export const dynamic = "force-dynamic";

/**
 * Calcula la variación de hoy a partir del cambio porcentual de cada activo ponderado por su valor en EUR
 */
function computeDailyChangeFromPositions(
  positions: T212Position[],
  totalValue: number
): { amount: number | null; pct: number | null } {
  if (totalValue <= 0) return { amount: 0, pct: 0 };
  if (positions.length === 0) return { amount: null, pct: null };

  let totalDeltaEur = 0;
  for (const pos of positions) {
    const val = pos.currentValue ?? ((pos.currentPrice || 0) * (pos.quantity || 0));
    const changePct = pos.dailyChangePct;
    if (val > 0 && (changePct == null || !Number.isFinite(changePct) || changePct <= -100)) {
      return { amount: null, pct: null };
    }
    if (val > 0 && changePct != null) {
      // previousVal = val / (1 + changePct / 100)
      // delta = val - previousVal
      const prevVal = val / (1 + changePct / 100);
      totalDeltaEur += (val - prevVal);
    }
  }

  const prevTotal = totalValue - totalDeltaEur;
  const pct = prevTotal > 0 ? Number(((totalDeltaEur / prevTotal) * 100).toFixed(2)) : 0;
  return { amount: Number(totalDeltaEur.toFixed(2)), pct };
}

function mergeEstimatedCharts(t212Points: ChartPoint[], revPoints: ChartPoint[], timeframe: Timeframe): ChartPoint[] {
  if (!t212Points.length) return revPoints;
  if (!revPoints.length) return t212Points;
  const allTs = [...t212Points, ...revPoints]
    .map(p => p.timestamp)
    .filter((t): t is number => typeof t === "number" && Number.isFinite(t));
  const spanMs = allTs.length >= 2 ? Math.max(...allTs) - Math.min(...allTs) : 0;
  const useWeeklyAll = timeframe === "ALL" && spanMs > 540 * 86400_000;
  const bucket = (timestamp: number) => {
    const date = new Date(timestamp);
    if (timeframe === "D") return String(Math.floor(timestamp / (15 * 60_000)));
    if (useWeeklyAll) return `W-${Math.floor(timestamp / (7 * 86400_000))}`;
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  };
  const map = new Map<string, { timestamp: number; t212?: ChartPoint; rev?: ChartPoint; tradeEvents: ChartEvent[] }>();
  for (const [source, points] of [["t212", t212Points], ["rev", revPoints]] as const) {
    for (const point of points) {
      if (point.timestamp == null) continue;
      const key = bucket(point.timestamp);
      const entry = map.get(key) ?? { timestamp: point.timestamp, tradeEvents: [] };
      entry.timestamp = Math.min(entry.timestamp, point.timestamp);
      entry.tradeEvents.push(...(point.tradeEvents ?? []));
      entry[source] = point;
      map.set(key, entry);
    }
  }
  let lastT212: ChartPoint | undefined;
  let lastRev: ChartPoint | undefined;
  return [...map.values()].sort((a, b) => a.timestamp - b.timestamp).map(entry => {
    if (entry.t212) lastT212 = entry.t212;
    if (entry.rev) lastRev = entry.rev;
    const a = lastT212;
    const b = lastRev;
    const totalValue = Number(((a?.totalValue ?? 0) + (b?.totalValue ?? 0)).toFixed(2));
    const totalInvested = Number(((a?.totalInvested ?? 0) + (b?.totalInvested ?? 0)).toFixed(2));
    const realProfit = Number((totalValue - totalInvested).toFixed(2));
    const label = entry.rev ?? entry.t212!;
    return {
      timestamp: entry.timestamp,
      date: label.date,
      fullDate: label.fullDate,
      totalValue,
      totalInvested,
      realProfit,
      realProfitPct: totalInvested > 0 ? Number((realProfit / totalInvested * 100).toFixed(2)) : 0,
      estimated: true,
      tradeEvents: entry.tradeEvents.sort((a, b) => a.timestamp - b.timestamp),
    };
  });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const brokerParam = searchParams.get("broker") as BrokerFilter | null;
  const broker: BrokerFilter = brokerParam && ["all", "t212", "revolut"].includes(brokerParam)
    ? brokerParam
    : "all";

  const force = searchParams.get("force") === "true";
  if (force) {
    clearApiCache();
    clearCandleCache();
    clearQuoteCache();
  }

  try {
    const timeframes: Timeframe[] = ["D", "W", "M", "6M", "Y", "ALL"];

    // 1. OBTENER DATOS DE TRADING 212 (solo si broker !== "revolut")
    let t212Positions: T212Position[] = [];
    let t212TotalValue = 0;
    let t212Invested = 0;
    let t212FreeCash = 0;
    let t212RealProfit = 0;
    let t212RealProfitPct = 0;
    let t212ChartData: Record<Timeframe, ChartPoint[]> = {} as Record<Timeframe, ChartPoint[]>;
    let transactions: T212Transaction[] = [];
    let isDemoData = false;
    let orderEvents: ChartEvent[] = [];
    let revolutTrades: DatedRevolutTrade[] = [];
    let tradeActivityNotice: string | undefined;
    const chartEventsNotice = "Curva histórica estimada a partir de cotizaciones y movimientos; no son valoraciones observadas. Las operaciones originales aparecen en la lista inferior.";

    if (broker !== "revolut") {
      const [sumRes, posRes, txRes, orders] = await Promise.all([
        getAccountSummary(force),
        getPositions(force),
        getCashTransactions(50, force),
        getOrderEvents(force).catch(() => {
          tradeActivityNotice = "No se pudo consultar el histórico de órdenes de Trading 212. La lista de operaciones puede estar incompleta; no se han inventado movimientos.";
          return [] as ChartEvent[];
        }),
      ]);
      transactions = txRes;
      orderEvents = orders;
      isDemoData = !!(sumRes.demoData || posRes.some(p => p.demoData) || txRes.some(t => t.demoData));

      const totalDeposited = transactions
        .filter((t) => t.type === "DEPOSIT")
        .reduce((acc, t) => acc + t.amount, 0);

      const totalWithdrawn = transactions
        .filter((t) => t.type === "WITHDRAW" || t.type === "WITHDRAWAL")
        .reduce((acc, t) => acc + Math.abs(t.amount), 0);

      t212Invested = totalDeposited - totalWithdrawn;
      if (t212Invested <= 0 && sumRes.total > 0) {
        throw new Error("No hay movimientos suficientes para calcular aportaciones y beneficio de Trading 212. No se sustituye el historial por el coste de posiciones actuales.");
      }

      t212TotalValue = sumRes.total;
      t212FreeCash = Math.max(0, Number((sumRes.cash?.free ?? 0).toFixed(2)));
      const t212ProfitCalc = calculateRealProfit({
        totalValue: t212TotalValue,
        totalInvested: t212Invested,
      });
      t212RealProfit = t212ProfitCalc.realProfit;
      t212RealProfitPct = t212ProfitCalc.realProfitPct;

      const events: ChartEvent[] = [
        ...orderEvents,
        ...transactions.filter(tx => tx.type === "DEPOSIT" && Number.isFinite(Date.parse(tx.dateTime))).map(tx => ({
          id: `T212:cash:${tx.id}`, type: "DEPOSIT" as const, broker: "T212" as const,
          timestamp: Date.parse(tx.dateTime),
          label: `Depósito · ${tx.amount.toLocaleString("es-ES", { style: "currency", currency: "EUR" })} · ${new Date(tx.dateTime).toLocaleString("es-ES")}`,
        })),
      ];
      t212ChartData = Object.fromEntries(await Promise.all(timeframes.map(async tf => {
        const points = await buildRealPortfolioHistory(tf, posRes, transactions, t212TotalValue, t212Invested, t212RealProfit);
        return [tf, attachChartEvents(points, events, tf)] as const;
      }))) as Record<Timeframe, ChartPoint[]>;

      t212Positions = posRes.map((p) => {
        const val = p.currentValue !== undefined ? p.currentValue : ((p.currentPrice || 0) * (p.quantity || 0));
        const cost = p.totalCost !== undefined ? p.totalCost : ((p.averagePrice || 0) * (p.quantity || 0));
        const ppl = p.ppl !== undefined ? p.ppl : (val - cost);
        const returnPct = cost > 0 ? (ppl / cost) * 100 : 0;
        const weightPct = t212TotalValue > 0 ? Math.min(100, (val / t212TotalValue) * 100) : 0;
        return {
          ...p,
          totalCost: Number(cost.toFixed(2)),
          currentValue: Number(val.toFixed(2)),
          ppl: Number(ppl.toFixed(2)),
          returnPct: Number(returnPct.toFixed(2)),
          weightPct: Number(weightPct.toFixed(2)),
          capitalWeightPct: capitalWeight({ ...p, totalCost: cost }, t212Invested) ?? undefined,
          broker: "T212" as const,
        };
      });
    }

    // 2. OBTENER DATOS DE REVOLUT (solo si broker !== "t212")
    let revolutPositions: T212Position[] = [];
    let revolutCashFlows: T212Transaction[] = [];
    let revolutHasCashFlows = false;
    let revolutTotalValue = 0;
    let revolutFreeCashInfo: RevolutFreeCashInfo | undefined;
    let revolutInvested = 0;
    let revolutProfit = 0;
    let revolutProfitPct = 0;
    let revolutChartData: Record<Timeframe, ChartPoint[]> = {} as Record<Timeframe, ChartPoint[]>;
    const unpricedPositions: NonNullable<DashboardData["unpricedPositions"]> = [];

    if (broker !== "t212") {
      const [positions, history, cashFlows] = await Promise.all([
        getRevolutPositions(unpricedPositions),
        getRevolutTrades(),
        getRevolutCashFlows(),
      ]);
      revolutTrades = history.trades;
      revolutPositions = positions;
      revolutCashFlows = cashFlows;
      revolutFreeCashInfo = await getRevolutFreeCash(revolutCashFlows, revolutTrades);
      const revolutPositionsValue = revolutPositions.reduce((acc, p) => acc + (p.currentValue || 0), 0);
      revolutTotalValue = Number((revolutPositionsValue + revolutFreeCashInfo.effectiveAmount).toFixed(2));
      const openPositionsCost = revolutPositions.reduce((acc, p) => acc + (p.totalCost || 0), 0);
      const netRevolutCash = revolutCashFlows.reduce((sum, tx) => sum + tx.amount, 0);
      revolutHasCashFlows = revolutCashFlows.length > 0 && netRevolutCash > 0;
      revolutInvested = revolutHasCashFlows ? Number(netRevolutCash.toFixed(2)) : openPositionsCost;
      revolutPositions = revolutPositions.map(p => ({
        ...p,
        weightPct: revolutTotalValue > 0 ? Number((((p.currentValue || 0) / revolutTotalValue) * 100).toFixed(2)) : 0,
        capitalWeightPct: capitalWeight(p, revolutInvested) ?? undefined,
      }));
      revolutProfit = revolutTotalValue - revolutInvested;
      revolutProfitPct = revolutInvested > 0 ? (revolutProfit / revolutInvested) * 100 : 0;

      if (revolutPositions.length) {
        const pricedHistory = await getRevolutTrades(new Set(revolutPositions.map(p => p.ticker)));
        const events: ChartEvent[] = [
          ...revolutTrades.map((trade, index) => ({
            id: `REVOLUT:${trade.ticker}:${trade.timestamp}:${trade.type}:${index}`,
            broker: "REVOLUT" as const, type: trade.type, timestamp: trade.timestamp,
            label: `${trade.type === "SELL" ? "Venta" : "Compra"} ${trade.ticker} · ${trade.totalEur.toLocaleString("es-ES", { style: "currency", currency: "EUR" })} · ${trade.date}`,
          })),
          ...revolutCashFlows
            .filter(tx => tx.type === "DEPOSIT" && Number.isFinite(Date.parse(tx.dateTime)))
            .map(tx => ({
              id: `REVOLUT:cash:${tx.id}`,
              broker: "REVOLUT" as const,
              type: "DEPOSIT" as const,
              timestamp: Date.parse(tx.dateTime),
              label: `Depósito Revolut · ${tx.amount.toLocaleString("es-ES", { style: "currency", currency: "EUR" })} · ${new Date(tx.dateTime).toLocaleDateString("es-ES")}`,
            })),
        ];
        revolutChartData = Object.fromEntries(await Promise.all(timeframes.map(async tf => {
          const points = await getRevolutChartPoints(tf, revolutTotalValue, revolutInvested,
            revolutPositions, pricedHistory.trades, pricedHistory.undatedBaselineEur);
          return [tf, attachChartEvents(points.map(point => ({ ...point, estimated: true })), events, tf)] as const;
        }))) as Record<Timeframe, ChartPoint[]>;
      }
    }

    // 3. GENERAR RESPUESTA SEGÚN EL BROKER SELECCIONADO
    let finalPositions: T212Position[];
    let finalTotalValue: number;
    let finalTotalInvested: number;
    let finalFreeCash: number;
    let finalRealProfit: number;
    let finalRealProfitPct: number;
    let finalDailyChange: { amount: number | null; pct: number | null };

    if (broker === "t212") {
      finalPositions = t212Positions;
      finalTotalValue = t212TotalValue;
      finalTotalInvested = t212Invested;
      finalFreeCash = t212FreeCash;
      finalRealProfit = t212RealProfit;
      finalRealProfitPct = t212RealProfitPct;
      finalDailyChange = computeDailyChangeFromPositions(t212Positions, finalTotalValue);
    } else if (broker === "revolut") {
      finalPositions = revolutPositions;
      finalTotalValue = revolutTotalValue;
      finalTotalInvested = revolutInvested;
      finalFreeCash = revolutFreeCashInfo?.effectiveAmount ?? 0;
      finalRealProfit = revolutProfit;
      finalRealProfitPct = revolutProfitPct;
      finalDailyChange = computeDailyChangeFromPositions(revolutPositions, finalTotalValue);
    } else {
      // "all" - TOTAL CONSOLIDADO (T212 + REVOLUT)
      finalTotalValue = t212TotalValue + revolutTotalValue;
      finalTotalInvested = t212Invested + revolutInvested;
      finalFreeCash = t212FreeCash + (revolutFreeCashInfo?.effectiveAmount ?? 0);
      finalRealProfit = finalTotalValue - finalTotalInvested;
      finalRealProfitPct = finalTotalInvested > 0 ? (finalRealProfit / finalTotalInvested) * 100 : 0;

      // Combinar posiciones y recalcular pesos
      const mergedPositions = [...t212Positions, ...revolutPositions].map((p) => ({
        ...p,
        weightPct: finalTotalValue > 0 ? Number((((p.currentValue || 0) / finalTotalValue) * 100).toFixed(2)) : 0,
        capitalWeightPct: capitalWeight(p, finalTotalInvested) ?? undefined,
      }));
      mergedPositions.sort((a, b) => (b.currentValue || 0) - (a.currentValue || 0));
      finalPositions = mergedPositions;

      finalDailyChange = computeDailyChangeFromPositions(finalPositions, finalTotalValue);
    }

    // Only the present value is observed; past points are visual estimates.
    const observedAt = new Date();
    const currentPoint: ChartPoint = {
      timestamp: observedAt.getTime(),
      date: "Hoy",
      fullDate: `Hoy, ${observedAt.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`,
      totalValue: Number(finalTotalValue.toFixed(2)),
      totalInvested: Number(finalTotalInvested.toFixed(2)),
      realProfit: Number(finalRealProfit.toFixed(2)),
      realProfitPct: Number(finalRealProfitPct.toFixed(2)),
    };
    const finalChartData = {} as Record<Timeframe, ChartPoint[]>;
    for (const tf of timeframes) {
      const t212 = t212ChartData[tf] ?? [];
      const revolut = revolutChartData[tf] ?? [];
      const estimated = broker === "t212" ? t212 : broker === "revolut" ? revolut
        : (t212TotalValue > 0 && t212.length < 2) || (revolutTotalValue > 0 && revolut.length < 2)
          ? [] : mergeEstimatedCharts(t212, revolut, tf);
      const previous = estimated.filter(point => point.estimated && point.timestamp != null
        && point.timestamp < observedAt.getTime() - 60_000 && point.totalInvested > 0);
      finalChartData[tf] = [...previous, currentPoint];
    }

    const allChartPoints = finalChartData["ALL"] || [];

    // Persist verified real-time observation when data is live & complete
    const canRecordObservation =
      !(broker !== "revolut" && isDemoData) &&
      finalTotalValue > 0 &&
      finalTotalInvested > 0 &&
      unpricedPositions.length === 0;

    const observedPoints = canRecordObservation
      ? await recordObservation(broker, {
          timestamp: observedAt.getTime(),
          totalValue: Number(finalTotalValue.toFixed(2)),
          totalInvested: Number(finalTotalInvested.toFixed(2)),
          realProfit: Number(finalRealProfit.toFixed(2)),
        }).catch(() => [])
      : await getObservations(broker).catch(() => []);

    const hasObservedTwrSeries = countDistinctObservationDays(observedPoints) >= 2;
    const hasObservedMonthlySeries = countDistinctObservationMonths(observedPoints) >= 2;

    const observedAllPoints = hasObservedTwrSeries
      ? observedChart(observedPoints, "ALL", observedAt.getTime())
      : [];

    // Hybrid transparent strategy (Option A):
    // Prefer verified observed series when >= 2 distinct days exist; otherwise compute
    // from the reconstructed ALL curve and mark metricsEstimated = true.
    const metricsSeries = hasObservedTwrSeries ? observedAllPoints : allChartPoints;
    const metricsEstimated = !hasObservedTwrSeries;
    const activeMetricsSeries = metricsSeries.filter(
      (p) => p.totalInvested > 0 && p.totalValue > 0 && typeof p.timestamp === "number"
    );

    const hasPortfolioActivity = finalTotalValue > 0 && finalTotalInvested > 0 && activeMetricsSeries.length >= 2;
    const twr = hasPortfolioActivity
      ? calculatePreciseTWR(activeMetricsSeries, finalTotalValue, finalTotalInvested)
      : null;
    const maxDrawdown = hasPortfolioActivity
      ? calculateMaxDrawdown(activeMetricsSeries)
      : null;

    const sp500StartTimestamp = hasPortfolioActivity ? activeMetricsSeries[0].timestamp : undefined;
    const sp500ReturnPct = hasPortfolioActivity && sp500StartTimestamp != null
      ? await fetchSp500PeriodReturn(sp500StartTimestamp)
      : null;
    const sp500Comparison = twr != null && sp500ReturnPct != null
      ? Number((twr - sp500ReturnPct).toFixed(2))
      : null;

    // Calcular Diversificación estructural HHI
    const diversification = calculatePortfolioDiversification(finalPositions);

    const baseMetrics = computePortfolioMetrics(
      finalPositions,
      finalTotalValue,
      allChartPoints,
      sp500ReturnPct
    );

    const metrics: PortfolioMetrics = {
      ...baseMetrics,
      twr,
      sp500Comparison,
      sp500ReturnPct,
      metricsEstimated: twr != null ? metricsEstimated : undefined,
      maxDrawdown,
      diversification,
    };

    // Enriquecer posiciones con avisos de Earnings próximos dinámicos
    const enrichedPositions = await Promise.all(
      finalPositions.map(async (pos) => {
        const earnings = await getUpcomingEarnings(pos.ticker);
        return {
          ...pos,
          nextEarningsDate: earnings?.date,
          earningsEstimate: earnings?.estimate,
        };
      })
    );

    const heatmapSeries = hasObservedMonthlySeries
      ? observedChart(observedPoints, "ALL", observedAt.getTime())
      : allChartPoints;
    const heatmap: DashboardData["heatmap"] = computeMonthlyHeatmapFromPoints(heatmapSeries);
    const heatmapEstimated = heatmap.length > 0 ? !hasObservedMonthlySeries : undefined;

    const liveFxRate = await getLiveEurUsdRate().catch(() => undefined);

    const taggedT212Transactions: T212Transaction[] = transactions.map(tx => ({ ...tx, broker: "T212" as const }));
    const mergedTransactions: T212Transaction[] =
      broker === "t212"
        ? taggedT212Transactions
        : broker === "revolut"
          ? revolutCashFlows
          : [...taggedT212Transactions, ...revolutCashFlows].sort(
              (a, b) => Date.parse(b.dateTime) - Date.parse(a.dateTime)
            );

    const payload: DashboardData = {
      unpricedPositions,
      chartEventsNotice,
      dataNotice: [
        ...(metricsEstimated || heatmapEstimated
          ? ["Métricas históricas (TWR, vs S&P 500 y rendimiento mensual) estimadas sobre la curva reconstruida mientras se acumulan valoraciones diarias reales."]
          : []),
        ...(broker !== "t212" && !revolutHasCashFlows ? ["Revolut: el resultado mostrado solo incluye posiciones abiertas; importa un extracto CSV con depósitos/retiradas para incluir aportaciones netas."] : []),
        ...(finalDailyChange.amount != null && finalPositions.length ? ["La variación diaria es una estimación basada en cotizaciones; puede no recoger divisa ni flujos de efectivo."] : []),
        ...(unpricedPositions.length ? ["Valoración parcial: los activos sin cotización no están incluidos en los importes ni en las métricas."] : []),
      ].join(" "),
      accountSummary: {
        totalValue: Number(finalTotalValue.toFixed(2)),
        totalInvested: Number(finalTotalInvested.toFixed(2)),
        freeCash: Number(finalFreeCash.toFixed(2)),
        revolutFreeCash: broker !== "t212" ? revolutFreeCashInfo : undefined,
        realProfit: Number(finalRealProfit.toFixed(2)),
        realProfitPct: Number(finalRealProfitPct.toFixed(2)),
        unrealizedProfit: Number(finalPositions.reduce((sum, pos) => sum + (pos.ppl || 0), 0).toFixed(2)),
        dailyChange: finalDailyChange,
      },
      metrics,
      positions: enrichedPositions,
      chartData: finalChartData,
      heatmap,
      heatmapEstimated,
      transactions: mergedTransactions.slice(0, 30),
      tradeActivity: buildTradeActivity(orderEvents, revolutTrades),
      tradeActivityNotice,
      isDemoData: broker !== "revolut" && isDemoData,
      revolutHasCashFlows,
      lastUpdated: new Date().toISOString(),
      broker,
      eurUsdRate: liveFxRate,
    };

    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error("[API /api/portfolio] Full Error:", err);
    return NextResponse.json(
      { error: "Error al obtener datos del portfolio", details: errorMsg },
      { status: 500 }
    );
  }
}
