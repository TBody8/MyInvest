import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "./quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "./fundamentalsCache";
import type { MarketRisk } from "@/types/fundamentals";
const execAsync = promisify(execFile);

export async function loadMarketRisk(ticker: string): Promise<MarketRisk> {
  const symbol = await resolveMarketSymbol(ticker);
  const key = `market-risk-v1:${symbol}`;
  const cached = await readFundamentalsCache<MarketRisk>(key);
  if (cached && Date.now() - cached.timestamp < 6 * 60 * 60_000) return cached.data;
  return refreshFundamentalsCache(key, async () => {
    const { stdout } = await execAsync("python", [path.join(process.cwd(), "src/lib/market_risk.py"), symbol],
      { timeout: 60000, maxBuffer: 1024 * 1024 });
    const result = JSON.parse(stdout.trim()) as MarketRisk;
    if (!result.observations) throw new Error("Histórico no disponible");
    return result;
  });
}
