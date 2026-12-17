import { NextRequest, NextResponse } from "next/server";
import { resolveMarketSymbol } from "@/lib/quotes";

export const dynamic = "force-dynamic";

interface LiveQuotePayload {
  ticker: string;
  symbol: string;
  price: number;
  changePct: number | null;
  currency: string;
  marketState: string;
  timestamp: number;
}

const quoteCache = new Map<string, { data: LiveQuotePayload; fetchedAt: number }>();
const MICRO_TTL_MS = 2000;

export async function GET(request: NextRequest) {
  const rawTicker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase().split("_")[0];
  if (!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(rawTicker)) {
    return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  }

  try {
    const symbol = await resolveMarketSymbol(rawTicker);
    const cached = quoteCache.get(symbol);
    if (cached && Date.now() - cached.fetchedAt < MICRO_TTL_MS) {
      return NextResponse.json(cached.data, { headers: { "Cache-Control": "no-store" } });
    }

    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d`,
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) {
      throw new Error(`Yahoo HTTP ${res.status}`);
    }

    const json = await res.json();
    const meta = json?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error("Precio no disponible");
    }

    const prevClose = Number(meta?.chartPreviousClose ?? meta?.previousClose);
    const changePct =
      Number.isFinite(prevClose) && prevClose > 0
        ? Number((((price - prevClose) / prevClose) * 100).toFixed(2))
        : null;

    const payload: LiveQuotePayload = {
      ticker: rawTicker,
      symbol,
      price: Number(price.toFixed(4)),
      changePct,
      currency: String(meta?.currency || "USD").toUpperCase(),
      marketState: String(meta?.marketState || "REGULAR").toUpperCase(),
      timestamp: Date.now(),
    };

    quoteCache.set(symbol, { data: payload, fetchedAt: Date.now() });
    if (quoteCache.size > 150) {
      const oldestKey = quoteCache.keys().next().value;
      if (oldestKey) quoteCache.delete(oldestKey);
    }

    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Error obteniendo cotización" },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
