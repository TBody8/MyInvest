import { NextRequest, NextResponse } from "next/server";
import { loadInsiderTrading } from "@/lib/insiderTradingServer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  const period = (request.nextUrl.searchParams.get("period") || "1y").trim().toLowerCase();
  const sourceParam = (request.nextUrl.searchParams.get("source") || "insiders").trim().toLowerCase();
  const source = sourceParam === "congress" ? "congress" : "insiders";

  if (!/^[A-Z0-9][A-Z0-9.^=_-]{0,39}$/.test(ticker)) {
    return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  }

  try {
    const data = await loadInsiderTrading(ticker, period, source);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Operaciones no disponibles para este activo" },
      { status: 502 }
    );
  }
}
