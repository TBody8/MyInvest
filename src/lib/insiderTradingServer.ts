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
  chartDate?: string | null;
  type: "buy" | "sell" | "option" | "grant" | "gift" | "tax" | "other";
  shares: number | null;
  value: number | null;
  price: number | null;
  text: string;
  sourceRecordId?: string;
  sourceUrl?: string;
  filingDate?: string;
  owner?: string;
  amountLow?: number | null;
  amountHigh?: number | null;
  instrumentType?: "stock" | "option" | "unspecified";
  declaredAction?: "purchase" | "sale" | "exchange";
  partialSale?: boolean;
}

export interface InsiderAmountRange { min: number | null; max: number | null }

export interface InsiderTimelinePoint {
  date: string;
  close: number;
  buyPrice: number | null;
  sellPrice: number | null;
  hasBuy: boolean;
  hasSell: boolean;
  buyCount: number;
  sellCount: number;
  buyValue: number | null;
  sellValue: number | null;
  buys: InsiderTransactionItem[];
  sells: InsiderTransactionItem[];
}

export interface InsiderTradingData {
  ticker: string;
  currency: string | null;
  transactionCurrency?: string | null;
  coverage?: {
    status: "partial" | "unavailable";
    provider: string | null;
    verifiedFilings: boolean;
    message: string;
    sources?: { label: string; url: string }[];
    earliestReturned?: string | null;
    latestReturned?: string | null;
    returnedRows?: number;
    sourceDocumentsLinked?: boolean;
    snapshotGeneratedAt?: string;
    sourceCheckedAt?: string;
    snapshotRevision?: string;
    stale?: boolean;
    refreshFailed?: boolean;
    priceUnavailable?: boolean;
    failedFilings?: number;
    latestHouseFiling?: string;
    latestSenateFiling?: string;
  };
  undatedRecords?: { insider: string; sourceUrl: string }[];
  unplottedCount?: number;
  sourceName?: string;
  summary: {
    totalBoughtUsd: number | null;
    totalSoldUsd: number | null;
    buyCount: number;
    sellCount: number;
    netFlowUsd: number | null;
    boughtRange?: InsiderAmountRange;
    soldRange?: InsiderAmountRange;
    netRange?: InsiderAmountRange;
    missingValueCount?: number;
    otherCount?: number;
  } | null;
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
  const cacheKey = `${source}-trading-v4:${symbol}:${period}`;

  const cached = await readFundamentalsCache<InsiderTradingData>(cacheKey);
  const maxAge = cached?.data.coverage?.status === "unavailable" || cached?.data.coverage?.stale
    ? 5 * 60_000 : 3 * 60 * 60_000;
  if (cached && Date.now() - cached.timestamp < maxAge) {
    return cached.data;
  }

  return refreshFundamentalsCache(cacheKey, async () => {
    const scriptFile = source === "congress" ? "get_congress_trades.py" : "get_insider_transactions.py";
    const scriptPath = path.join(process.cwd(), "src/lib", scriptFile);
    const { stdout } = await execAsync("python", [scriptPath, symbol, period], {
      timeout: source === "congress" ? 150000 : 60000,
      maxBuffer: 16 * 1024 * 1024,
    });

    const result = JSON.parse(stdout.trim()) as InsiderTradingData;
    if (result.error) throw new Error(result.error);
    if (!result.coverage || !["partial", "unavailable"].includes(result.coverage.status)
      || !Array.isArray(result.timeline) || !Array.isArray(result.transactions)
      || (result.coverage.status === "unavailable" && (result.summary !== null || result.transactions.length)))
      throw new Error("Respuesta del proveedor sin cobertura válida.");
    return result;
  });
}
