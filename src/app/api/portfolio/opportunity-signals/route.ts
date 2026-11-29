import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

export const dynamic = "force-dynamic";

const execAsync = promisify(execFile);

export interface OpportunitySignal {
  ticker: string;
  isEtf: boolean;
  signal: "buy" | "hold" | "sell";
  score: number;
  label: string;
  badgeColor: "emerald" | "amber" | "rose" | "sky";
  metrics: {
    rsi?: number;
    upside?: number | null;
    targetPrice?: number | null;
    currentPrice?: number;
    recommendation?: string;
    pullback?: number;
    sma50?: number | null;
    insiderTrend?: string;
    type?: string;
  };
  reason: string;
}

export async function GET(request: NextRequest) {
  const tickersParam = request.nextUrl.searchParams.get("tickers") || "";
  const tickers = tickersParam
    .split(",")
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
  if (tickers.length > 30 || tickersParam.length > 700 || tickers.some(t => !/^[A-Z0-9][A-Z0-9.^=_-]{0,39}$/.test(t))) {
    return NextResponse.json({ error: "Lista de símbolos no válida" }, { status: 400 });
  }

  if (tickers.length === 0) {
    return NextResponse.json({ signals: {} });
  }

  const cacheKey = `portfolio-timing-signals-v2:${tickers.sort().join("_")}`;

  try {
    const cached = await readFundamentalsCache<Record<string, OpportunitySignal>>(cacheKey);
    if (cached && Date.now() - cached.timestamp < 2 * 60 * 60_000) {
      return NextResponse.json({ signals: cached.data });
    }

    const data = await refreshFundamentalsCache(cacheKey, async () => {
      const scriptPath = path.join(process.cwd(), "src/lib/get_asset_opportunity_score.py");
      const { stdout } = await execAsync("python", [scriptPath, ...tickers], {
        timeout: 30000,
        maxBuffer: 4 * 1024 * 1024,
      });

      return JSON.parse(stdout.trim()) as Record<string, OpportunitySignal>;
    });

    return NextResponse.json({ signals: data });
  } catch (err: any) {
    console.warn("[Opportunity Signals Error]", err?.message);
    return NextResponse.json({ signals: {} });
  }
}
