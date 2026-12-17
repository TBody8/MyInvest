import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";
import type { MarketBreadthData } from "@/app/api/macro/breadth/route";

const execAsync = promisify(execFile);
const BREADTH_CACHE_KEY = "macro-breadth-v1";
const BREADTH_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3");

export async function loadMarketBreadth(force = false): Promise<MarketBreadthData | null> {
  const cached = force ? null : await readFundamentalsCache<MarketBreadthData>(BREADTH_CACHE_KEY).catch(() => null);
  if (cached && Date.now() - cached.timestamp < BREADTH_TTL_MS) {
    return cached.data;
  }

  try {
    return await refreshFundamentalsCache<MarketBreadthData>(BREADTH_CACHE_KEY, async () => {
      const scriptPath = path.join(process.cwd(), "src/lib/get_market_breadth.py");
      const { stdout } = await execAsync(PYTHON_BIN, [scriptPath], {
        timeout: 65000,
        maxBuffer: 8 * 1024 * 1024,
      });
      const parsed = JSON.parse(stdout.trim());
      if (parsed.error) throw new Error(parsed.error);
      return parsed as MarketBreadthData;
    });
  } catch (err) {
    console.warn("[MarketBreadthServer] Refresh failed, using stale if available:", err instanceof Error ? err.message : err);
    return cached?.data || null;
  }
}
