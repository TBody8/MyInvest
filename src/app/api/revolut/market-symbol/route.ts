import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { clearQuoteCache, fetchNativeQuote } from "@/lib/quotes";
import { clearCandleCache } from "@/lib/marketHistory";
import { readLedger } from "@/lib/revolutAccounting";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const ticker = typeof body.ticker === "string" ? body.ticker.trim().toUpperCase() : "";
    const symbol = typeof body.symbol === "string" ? body.symbol.trim().toUpperCase() : "";
    if (![ticker, symbol].every(s => /^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(s)) || body.confirmed !== true) {
      return NextResponse.json({ error: "Selecciona y confirma el instrumento y su mercado." }, { status: 400 });
    }
    const position = await prisma.revolutPosition.findUnique({ where: { ticker } });
    if (!position) return NextResponse.json({ error: "Posición no encontrada" }, { status: 404 });
    const quote = await fetchNativeQuote(symbol);
    const expectedCurrency = readLedger(position).instrument?.currency;
    if (expectedCurrency && quote.currency !== expectedCurrency) {
      return NextResponse.json({ error: `El extracto indica ${expectedCurrency}, pero este mercado cotiza en ${quote.currency}. Selecciona la cotización del mercado de tu compra.` }, { status: 400 });
    }
    if (body.currency !== quote.currency) {
      return NextResponse.json({ error: "La divisa de la cotización ha cambiado. Revisa de nuevo el instrumento." }, { status: 400 });
    }
    await prisma.appSetting.upsert({ where: { key: `market-symbol:${ticker}` },
      create: { key: `market-symbol:${ticker}`, value: symbol }, update: { value: symbol } });
    clearQuoteCache();
    clearCandleCache();
    return NextResponse.json({ success: true, symbol, currency: quote.currency });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo verificar la cotización" }, { status: 502 });
  }
}
