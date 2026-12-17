import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

const execAsync = promisify(execFile);
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3");

export interface ScreenerItem {
  ticker: string;
  sector?: string;
  price: number | null;
  change1dPct: number | null;
  sma50: number | null;
  sma200: number | null;
  distSma50Pct: number | null;
  distSma200Pct: number | null;
  rsi14: number | null;
  atr14?: number | null;
  atrPct?: number | null;
  adx14?: number | null;
  relVolume?: number | null;
  rs3mPct?: number | null;
  high52w: number | null;
  pctFromHigh52w: number | null;
  avgVolume: number | null;
  setup: "pullback" | "breakout" | "none";
  setupScore: number;
  nextEarningsDate: string | null;
  daysToEarnings: number | null;
  earningsWarning: boolean;
  sparkline: number[];
}

export interface OpportunityScreenerData {
  updatedAt: string;
  lastBarDate?: string | null;
  universeSize: number;
  counts: {
    pullback: number;
    breakout: number;
    totalSetups: number;
  };
  items: ScreenerItem[];
}

export function sanitizeScreenerExtras(raw: string | null): string[] {
  if (!raw) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const clean = part.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "");
    if (clean && clean.length <= 10 && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= 25) break;
    }
  }
  return out.sort();
}

export function getScreenerCacheKey(extras: string[] = []): string {
  return extras.length > 0 ? `macro-screener-v3:${extras.join(",")}` : "macro-screener-v3";
}

export async function loadOpportunityScreener(
  extras: string[] = [],
  force = false
): Promise<OpportunityScreenerData> {
  const cacheKey = getScreenerCacheKey(extras);
  const cached = force ? null : await readFundamentalsCache<OpportunityScreenerData>(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    return cached.data;
  }

  return refreshFundamentalsCache<OpportunityScreenerData>(cacheKey, async () => {
    const scriptPath = path.join(process.cwd(), "src/lib/get_opportunity_screener.py");
    const args = extras.length > 0 ? [scriptPath, extras.join(",")] : [scriptPath];
    const { stdout } = await execAsync(PYTHON_BIN, args, {
      timeout: 75000,
      maxBuffer: 8 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout.trim());
    if (parsed.error) {
      throw new Error(parsed.error);
    }
    return parsed as OpportunityScreenerData;
  });
}
