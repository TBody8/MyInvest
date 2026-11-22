import { NextRequest, NextResponse } from "next/server";
import { loadFundamentals } from "@/lib/fundamentalsServer";
import type { FundamentalPeriodType } from "@/types/fundamentals";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  const ticker = (params.get("ticker") || "NVDA").trim().toUpperCase();
  const period = (params.get("period") || "annual").toLowerCase();
  const section = (params.get("section") || "full").toLowerCase();
  if (!/^[A-Z0-9][A-Z0-9.^=_-]{0,39}$/.test(ticker)
    || !["annual", "quarterly", "ttm"].includes(period)
    || !["full", "core", "valuation", "estimates"].includes(section)) {
    return NextResponse.json({ error: "Ticker, período o sección no válidos" }, { status: 400 });
  }
  try {
    const { data, cacheStatus } = await loadFundamentals(ticker, period as FundamentalPeriodType,
      section as "full" | "core" | "valuation" | "estimates", { force: params.get("force") === "true" });
    return NextResponse.json(data, { headers: { "x-cache": cacheStatus, "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[Fundamentals]", error);
    return NextResponse.json({ error: "No se pudieron obtener los datos fundamentales. Reintenta en unos instantes." }, { status: 502 });
  }
}
