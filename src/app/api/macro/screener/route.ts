import { NextRequest, NextResponse } from "next/server";
import { readFundamentalsCache } from "@/lib/fundamentalsCache";
import {
  getScreenerCacheKey,
  loadOpportunityScreener,
  sanitizeScreenerExtras,
  type OpportunityScreenerData,
} from "@/lib/opportunityScreener";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

export async function GET(request: NextRequest) {
  const force = request.nextUrl.searchParams.get("force") === "true";
  const extras = sanitizeScreenerExtras(request.nextUrl.searchParams.get("extra"));
  try {
    const data = await loadOpportunityScreener(extras, force);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[Opportunity Screener] Error:", err);
    const cacheKey = getScreenerCacheKey(extras);
    const stale = await readFundamentalsCache<OpportunityScreenerData>(cacheKey).catch(() => null);
    if (stale) {
      return NextResponse.json(stale.data, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json(
      { error: "No se pudo calcular el radar de oportunidades técnicas." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
