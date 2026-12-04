import { after } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "./quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "./fundamentalsCache";
import type { CompanyFundamentalsData, FundamentalPeriodType } from "@/types/fundamentals";
import { fundamentalsVersion } from "./fundamentalsVersion";

const execAsync = promisify(execFile);
type Section = "full" | "core" | "valuation" | "estimates";
type Payload = CompanyFundamentalsData | Record<string, CompanyFundamentalsData>;

/** Shared server-side loader: AI never trusts financial values sent by a browser. */
export async function loadFundamentals(ticker: string, period: FundamentalPeriodType, section: Section,
  { force = false, allowStale = true } = {}) {
  const symbol = await resolveMarketSymbol(ticker);
  const bundled = section === "core" && ["quarterly", "ttm"].includes(period);
  const requestPeriod = bundled ? "quarterly_bundle" : section === "valuation" ? "annual" : period;
  const pick = (payload: Payload): CompanyFundamentalsData => bundled
    ? (payload as Record<string, CompanyFundamentalsData>)[period] : payload as CompanyFundamentalsData;
  const versioned = (data: CompanyFundamentalsData) => ({ ...data, contentVersion: fundamentalsVersion(data) });
  const key = `v14:${symbol}:${requestPeriod}:${section}`;
  const load = () => refreshFundamentalsCache(key, async () => {
    const { stdout } = await execAsync("python", [
      path.join(process.cwd(), "src/lib/get_company_fundamentals.py"), symbol, requestPeriod, section,
    ], { timeout: 60000, maxBuffer: 10 * 1024 * 1024 });
    const payload = JSON.parse(stdout.trim()) as Payload;
    const values = bundled ? Object.values(payload) as CompanyFundamentalsData[] : [payload as CompanyFundamentalsData];
    if (values.some(value => value.error || !value.profile)) throw new Error("Sin datos de esta empresa");
    return payload;
  });
  const cached = force ? null : await readFundamentalsCache<Payload>(key);
  if (cached && Date.now() - cached.timestamp < (allowStale ? 7 * 24 : 2) * 60 * 60_000) {
    const stale = Date.now() - cached.timestamp >= 2 * 60 * 60_000;
    if (stale) after(async () => { try { await load(); } catch { console.warn("[Fundamentals] Refresh failed"); } });
    return { data: { ...versioned(pick(cached.data)), cacheStale: stale }, cacheStatus: stale ? "STALE" : "HIT" };
  }
  return { data: versioned(pick(await load())), cacheStatus: "MISS" };
}
