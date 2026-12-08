import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "@/lib/quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

export const dynamic = "force-dynamic";
const execAsync = promisify(execFile);

export interface TickerSectorInfo {
  symbol: string;
  isEtf: boolean;
  sector: string | null;
  sectorWeights: Record<string, number> | null;
}

const SECTOR_TTL_MS = 30 * 24 * 60 * 60_000; // 30 días (los sectores apenas cambian)

export async function GET(request: NextRequest) {
  const rawParam = (request.nextUrl.searchParams.get("tickers") || "").trim();
  if (!rawParam) {
    return NextResponse.json({ sectors: {} }, { headers: { "Cache-Control": "no-store" } });
  }

  const rawTickers = rawParam
    .split(",")
    .map((t) => t.trim().toUpperCase())
    .filter((t) => /^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(t))
    .slice(0, 60);

  if (rawTickers.length === 0) {
    return NextResponse.json({ sectors: {} }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    // 1. Resolver cada ticker a su símbolo de mercado y comprobar caché SQLite individual
    const resolvedEntries = await Promise.all(
      rawTickers.map(async (raw) => {
        const symbol = await resolveMarketSymbol(raw);
        const cacheKey = `sector-v1:${symbol}`;
        const cached = await readFundamentalsCache<TickerSectorInfo>(cacheKey);
        const hit =
          cached && Date.now() - cached.timestamp < SECTOR_TTL_MS ? cached.data : null;
        return { raw, symbol, cacheKey, hit };
      })
    );

    const sectors: Record<string, TickerSectorInfo> = {};
    const missingBySymbol = new Map<string, { rawList: string[]; cacheKey: string }>();

    for (const entry of resolvedEntries) {
      if (entry.hit) {
        sectors[entry.raw] = entry.hit;
      } else {
        const existing = missingBySymbol.get(entry.symbol);
        if (existing) {
          existing.rawList.push(entry.raw);
        } else {
          missingBySymbol.set(entry.symbol, {
            rawList: [entry.raw],
            cacheKey: entry.cacheKey,
          });
        }
      }
    }

    // 2. Consultar en batch a Python solo los símbolos que no estén en caché
    if (missingBySymbol.size > 0) {
      const missingSymbols = Array.from(missingBySymbol.keys());
      const { stdout } = await execAsync(
        "python",
        [path.join(process.cwd(), "src/lib/get_portfolio_sectors.py"), ...missingSymbols],
        { timeout: 35000, maxBuffer: 2 * 1024 * 1024 }
      );
      const fetched = JSON.parse(stdout.trim()) as Record<string, TickerSectorInfo>;

      await Promise.all(
        missingSymbols.map(async (sym) => {
          const info = fetched[sym] ?? {
            symbol: sym,
            isEtf: false,
            sector: null,
            sectorWeights: null,
          };
          const meta = missingBySymbol.get(sym)!;
          // Guardar en caché solo si devolvió información real o ETF válido
          if (info.sector || info.sectorWeights || info.isEtf) {
            await refreshFundamentalsCache(meta.cacheKey, async () => info);
          }
          for (const raw of meta.rawList) {
            sectors[raw] = info;
          }
        })
      );
    }

    return NextResponse.json(
      { sectors },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { sectors: {} },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
