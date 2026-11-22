import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "./quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "./fundamentalsCache";

const execAsync = promisify(execFile);

export interface InsiderTransactionItem {
  date: string;
  insider: string;
  position: string;
  type: "buy" | "sell" | "option" | "grant" | "gift" | "other";
  shares: number;
  value: number;
  price: number | null;
  text: string;
}

export interface InsiderTimelinePoint {
  date: string;
  close: number;
  buyPrice: number | null;
  sellPrice: number | null;
  hasBuy: boolean;
  hasSell: boolean;
  buyCount: number;
  sellCount: number;
  buyValue: number;
  sellValue: number;
  buys: InsiderTransactionItem[];
  sells: InsiderTransactionItem[];
}

export interface InsiderTradingData {
  ticker: string;
  currency: string;
  sourceName?: string;
  summary: {
    totalBoughtUsd: number;
    totalSoldUsd: number;
    buyCount: number;
    sellCount: number;
    netFlowUsd: number;
  };
  timeline: InsiderTimelinePoint[];
  transactions: InsiderTransactionItem[];
  retrievedAt: string;
  error?: string;
}

export async function loadInsiderTrading(
  ticker: string,
  period = "1y",
  source: "insiders" | "congress" = "insiders"
): Promise<InsiderTradingData> {
  const symbol = await resolveMarketSymbol(ticker);
  const cacheKey = `${source}-trading-v1:${symbol}:${period}`;

  const cached = await readFundamentalsCache<InsiderTradingData>(cacheKey);
  if (cached && Date.now() - cached.timestamp < 3 * 60 * 60_000) {
    return cached.data;
  }

  return refreshFundamentalsCache(cacheKey, async () => {
    const scriptFile = source === "congress" ? "get_congress_trades.py" : "get_insider_transactions.py";
    const scriptPath = path.join(process.cwd(), "src/lib", scriptFile);
    const { stdout } = await execAsync("python", [scriptPath, symbol, period], {
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024,
    });

    const result = JSON.parse(stdout.trim()) as InsiderTradingData;
    if (result.error) throw new Error(result.error);
    return result;
  });
}
