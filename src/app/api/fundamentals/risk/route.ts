import { NextRequest, NextResponse } from "next/server";
import { loadMarketRisk } from "@/lib/marketRiskServer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.^=_-]{0,39}$/.test(ticker)) return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  try {
    const data = await loadMarketRisk(ticker);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Riesgo de mercado no disponible" }, { status: 502 });
  }
}
