import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "@/lib/quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

export const dynamic = "force-dynamic";
const execAsync = promisify(execFile);

interface SectorPeersResponse {
  ticker: string;
  industry: string | null;
  sector: string | null;
  peers: Array<{ ticker: string; name: string }>;
}

export async function GET(request: NextRequest) {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(ticker)) {
    return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  }
  try {
    const symbol = await resolveMarketSymbol(ticker);
    const key = `peers-v1:${symbol}`;
    const cached = await readFundamentalsCache<SectorPeersResponse>(key);
    if (cached && Date.now() - cached.timestamp < 7 * 24 * 60 * 60_000) {
      return NextResponse.json(cached.data, { headers: { "Cache-Control": "no-store" } });
    }
    const data = await refreshFundamentalsCache<SectorPeersResponse>(key, async () => {
      const { stdout } = await execAsync(
        "python",
        [path.join(process.cwd(), "src/lib/get_sector_peers.py"), symbol],
        { timeout: 25000, maxBuffer: 1024 * 1024 }
      );
      return JSON.parse(stdout.trim()) as SectorPeersResponse;
    });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { ticker, industry: null, sector: null, peers: [] },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
