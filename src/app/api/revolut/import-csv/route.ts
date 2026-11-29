import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { parseTradingStatement, parseTradingStatementCashFlows, type ImportedCashFlow } from "@/lib/revolutCsv";
import { REVOLUT_CASH_FLOWS_KEY } from "@/lib/revolut";
import { PurchaseValidationError, readLedger } from "@/lib/revolutAccounting";
import { createHash } from "crypto";
import { fetchNativeQuote } from "@/lib/quotes";

export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (typeof body.csv !== "string" || body.csv.length > 5_000_000) throw new PurchaseValidationError("CSV no válido o demasiado grande");
    const positions = parseTradingStatement(body.csv);
    const cashFlows = parseTradingStatementCashFlows(body.csv);
    const unresolvedTickers: string[] = [];
    // Validate outside the transaction: provider failures must never erase trades
    // or hold the SQLite write lock while waiting for the network.
    await Promise.all([...positions].filter(([, p]) => p.quantity > 1e-10).map(async ([ticker]) => {
      try { await fetchNativeQuote(ticker); }
      catch { unresolvedTickers.push(ticker); }
    }));
    const hash = createHash("sha256").update(body.csv).digest("hex");
    const { importedTickers, importedCashFlowsCount } = await prisma.$transaction(async tx => {
      const key = `revolut-import:${hash}`;
      const alreadyImported = !!(await tx.appSetting.findUnique({ where: { key } }));

      // Merge cash flows (deposits & withdrawals) idempotently by deterministic id
      let addedCashCount = 0;
      if (cashFlows.length > 0) {
        const existingRow = await tx.appSetting.findUnique({ where: { key: REVOLUT_CASH_FLOWS_KEY } });
        let existingFlows: ImportedCashFlow[] = [];
        try {
          const parsed = existingRow ? JSON.parse(existingRow.value) : [];
          if (Array.isArray(parsed)) existingFlows = parsed;
        } catch {
          existingFlows = [];
        }
        const byId = new Map<string, ImportedCashFlow>();
        for (const f of existingFlows) {
          if (f && typeof f.id === "string") byId.set(f.id, f);
        }
        for (const f of cashFlows) {
          if (!byId.has(f.id)) addedCashCount++;
          byId.set(f.id, f);
        }
        if (addedCashCount > 0 || !existingRow) {
          const merged = Array.from(byId.values()).sort((a, b) => a.dateTime.localeCompare(b.dateTime));
          await tx.appSetting.upsert({
            where: { key: REVOLUT_CASH_FLOWS_KEY },
            create: { key: REVOLUT_CASH_FLOWS_KEY, value: JSON.stringify(merged) },
            update: { value: JSON.stringify(merged) },
          });
        }
      }

      if (alreadyImported) return { importedTickers: [] as string[], importedCashFlowsCount: addedCashCount };

      const tickers: string[] = [];
      for (const [ticker, p] of positions) {
        const previous = await tx.revolutPosition.findUnique({ where: { ticker } });
        if (previous && readLedger(previous).purchases.some(buy => buy.date > p.trades[p.trades.length - 1].date)) {
          throw new PurchaseValidationError(`Hay compras de ${ticker} posteriores al extracto; importa uno actualizado`);
        }
        // Keep the previous record and full imported trade details for reconciliation.
        const lastTrade = p.trades[p.trades.length - 1];
        const previousInstrument = previous ? readLedger(previous).instrument : undefined;
        const importedIsin = p.trades.find(t => t.isin)?.isin;
        const changedIdentity = importedIsin && previousInstrument?.isin && importedIsin !== previousInstrument.isin;
        if (changedIdentity) {
          await tx.appSetting.deleteMany({ where: { key: `market-symbol:${ticker}` } });
        }
        const instrument = { isin: importedIsin || previousInstrument?.isin,
          name: p.trades.find(t => t.name)?.name || (changedIdentity ? undefined : previousInstrument?.name),
          exchange: lastTrade.exchange || (changedIdentity ? undefined : previousInstrument?.exchange),
          currency: lastTrade.currency };
        const notes = JSON.stringify({ version: 2, baseline: { quantity: p.quantity, costEur: p.quantity * p.averagePrice },
          purchases: [], importedTrades: p.trades, instrument, sourceHash: hash, legacyNotes: previous?.notes || null });
        if (p.quantity > 1e-10) {
          await tx.revolutPosition.upsert({ where: { ticker },
            create: { ticker, quantity: p.quantity, averagePrice: p.averagePrice, name: instrument.name, notes },
            update: { quantity: p.quantity, averagePrice: p.averagePrice, ...(instrument.name ? { name: instrument.name } : {}), notes } });
          tickers.push(ticker);
        } else {
          await tx.appSetting.upsert({ where: { key: `revolut-closed:${hash}:${ticker}` },
            create: { key: `revolut-closed:${hash}:${ticker}`, value: notes }, update: { value: notes } });
          await tx.revolutPosition.deleteMany({ where: { ticker } });
        }
      }
      await tx.appSetting.create({ data: { key, value: JSON.stringify({ importedAt: new Date().toISOString(), tickers, cashFlowsCount: cashFlows.length }) } });
      return { importedTickers: tickers, importedCashFlowsCount: addedCashCount };
    });
    const warning = unresolvedTickers.length ? ` Cotización pendiente de revisar: ${unresolvedTickers.sort().join(", ")}. Las operaciones se han conservado.` : "";
    const cashNote = importedCashFlowsCount > 0 ? ` y ${importedCashFlowsCount} movimientos de efectivo (depósitos/retiradas)` : "";
    const baseMsg = importedTickers.length
      ? `${importedTickers.length} posiciones conciliadas${cashNote}.`
      : importedCashFlowsCount > 0
        ? `${importedCashFlowsCount} movimientos de efectivo (depósitos/retiradas) importados del extracto.`
        : "Este extracto ya estaba importado o solo contiene posiciones cerradas.";
    return NextResponse.json({
      success: true,
      importedCount: importedTickers.length,
      importedTickers,
      importedCashFlowsCount,
      unresolvedTickers,
      message: baseMsg + warning,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Error al importar" }, { status: error instanceof PurchaseValidationError || error instanceof SyntaxError ? 400 : 500 });
  }
}
