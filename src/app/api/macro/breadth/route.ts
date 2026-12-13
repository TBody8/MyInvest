import { NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

export const dynamic = "force-dynamic";
const execAsync = promisify(execFile);

export interface BreadthSeriesPoint {
  date: string;
  sp500: number;
  adLine: number | null;
  mcclellan: number | null;
  pctAbove50: number | null;
  pctAbove200: number | null;
}

export interface RiskRatioSeriesPoint {
  date: string;
  ratio: number;
  sma50: number | null;
}

export interface RiskRatioItem {
  id: string;
  label: string;
  title: string;
  subtitle: string;
  latest: number | null;
  change20dPct: number | null;
  change60dPct: number | null;
  status: "risk_on" | "risk_off";
  series: RiskRatioSeriesPoint[];
}

export interface MarketBreadthData {
  updatedAt: string;
  sampleSize: number;
  diagnosis: {
    code: string;
    label: string;
    tone: "emerald" | "amber" | "rose" | "sky" | "zinc";
    summary: string;
  };
  breadth: {
    pctAboveSma50: number | null;
    pctAboveSma200: number | null;
    newHighs52w: number;
    newLows52w: number;
    mcclellan: number | null;
    advancers: number;
    decliners: number;
    series: BreadthSeriesPoint[];
  };
  risk: {
    riskOnCount: number;
    totalRatios: number;
    ratios: RiskRatioItem[];
  };
}

const CACHE_KEY = "macro-breadth-v1";
const TTL_MS = 6 * 60 * 60_000; // 6 horas

export async function GET() {
  try {
    const cached = await readFundamentalsCache<MarketBreadthData>(CACHE_KEY);
    if (cached && Date.now() - cached.timestamp < TTL_MS) {
      return NextResponse.json(cached.data, { headers: { "Cache-Control": "no-store" } });
    }

    const data = await refreshFundamentalsCache<MarketBreadthData>(CACHE_KEY, async () => {
      const { stdout } = await execAsync(
        "python",
        [path.join(process.cwd(), "src/lib/get_market_breadth.py")],
        { timeout: 60000, maxBuffer: 4 * 1024 * 1024 }
      );
      const parsed = JSON.parse(stdout.trim());
      if (parsed.error) throw new Error(parsed.error);
      return parsed as MarketBreadthData;
    });

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "No se pudo calcular la amplitud de mercado en este momento." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
