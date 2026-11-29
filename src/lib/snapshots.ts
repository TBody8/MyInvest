import prisma from "@/lib/db";
import { getAccountSummary, getPositions, getCashTransactions } from "@/lib/trading212";
import { calculateRealProfit } from "@/lib/calculations";
import { recordObservation } from "@/lib/observedHistory";
import type { Timeframe, ChartPoint } from "@/types/trading212";

/** Capture a fresh live account state. Never persist demo or stale fallback data. */
export async function captureSnapshot(): Promise<{ success: boolean; snapshotId?: number; error?: string }> {
  try {
    const [summary, positions, transactions] = await Promise.all([
      getAccountSummary(true), getPositions(true), getCashTransactions(100, true),
    ]);
    if (summary.demoData || positions.some(p => p.demoData) || transactions.some(t => t.demoData)) {
      throw new Error("No se guardan snapshots con datos de demostración.");
    }
    const deposited = transactions.filter(t => t.type === "DEPOSIT").reduce((sum, t) => sum + t.amount, 0);
    const withdrawn = transactions.filter(t => t.type === "WITHDRAW" || t.type === "WITHDRAWAL")
      .reduce((sum, t) => sum + Math.abs(t.amount), 0);
    const netInvested = deposited - withdrawn;
    if (netInvested <= 0 && summary.total > 0) {
      throw new Error("No hay movimientos suficientes para calcular la aportación neta; snapshot omitido.");
    }
    const totalValue = summary.total;
    const { realProfit, realProfitPct } = calculateRealProfit({ totalValue, totalInvested: netInvested });
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const existing = await prisma.accountSnapshot.findFirst({
      where: { date: { gte: today, lt: new Date(today.getTime() + 86400_000) } },
    });
    const snapshot = await prisma.$transaction(async tx => {
      const values = {
        totalValue, totalInvested: netInvested, realProfit, realProfitPct,
        unrealizedProfit: summary.investments.ppl,
        freeCash: summary.cash.free,
        positionsCount: positions.length,
      };
      const account = existing
        ? await tx.accountSnapshot.update({ where: { id: existing.id }, data: values })
        : await tx.accountSnapshot.create({ data: { date: today, ...values } });
      if (existing) await tx.positionSnapshot.deleteMany({ where: { snapshotId: account.id } });
      if (positions.length) {
        await tx.positionSnapshot.createMany({
          data: positions.map(p => {
            const val = p.currentValue ?? p.currentPrice * p.quantity;
            const cost = p.totalCost ?? p.averagePrice * p.quantity;
            return {
              snapshotId: account.id,
              ticker: p.ticker,
              name: p.name || p.ticker,
              quantity: p.quantity,
              averagePrice: p.averagePrice,
              currentPrice: p.currentPrice,
              ppl: p.ppl ?? val - cost,
              totalCost: cost,
              currentValue: val,
              weight: totalValue > 0 ? val / totalValue * 100 : 0,
            };
          }),
        });
      }
      return account;
    });
    await recordObservation("t212", {
      timestamp: now.getTime(),
      totalValue: Number(totalValue.toFixed(2)),
      totalInvested: Number(netInvested.toFixed(2)),
      realProfit: Number(realProfit.toFixed(2)),
    }).catch(() => {});
    return { success: true, snapshotId: snapshot.id };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Error capturing snapshot:", message);
    return { success: false, error: message };
  }
}

// Legacy snapshots predate provenance tracking; do not claim they are a
// complete observed history or extrapolate from a current balance.
export async function getChartPoints(_timeframe: Timeframe): Promise<ChartPoint[]> {
  return [];
}
