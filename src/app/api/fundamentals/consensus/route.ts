import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "@/lib/quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";
import type { AnalystConsensusData } from "@/types/fundamentals";

export const dynamic = "force-dynamic";
const execAsync = promisify(execFile);

interface TargetSnapshot {
  date: string;
  price: number;
  targetPrice: number;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(ticker)) {
    return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  }

  try {
    const symbol = await resolveMarketSymbol(ticker);
    const cacheKey = `consensus-v1:${symbol}`;
    const snapKey = `consensus-snap-v1:${symbol}`;

    const cached = await readFundamentalsCache<AnalystConsensusData>(cacheKey);
    if (cached && Date.now() - cached.timestamp < 6 * 60 * 60_000) {
      return NextResponse.json(cached.data, { headers: { "Cache-Control": "no-store" } });
    }

    const data = await refreshFundamentalsCache<AnalystConsensusData>(cacheKey, async () => {
      const { stdout } = await execAsync(
        "python",
        [path.join(process.cwd(), "src/lib/get_analyst_consensus.py"), symbol],
        { timeout: 60000, maxBuffer: 4 * 1024 * 1024 }
      );
      const parsed = JSON.parse(stdout.trim()) as AnalystConsensusData;

      // Persist daily official target snapshot in SQLite so real history accumulates over time
      if (parsed.currentPrice != null && parsed.targetMeanPrice != null && parsed.updatedAt) {
        try {
          const existing = await readFundamentalsCache<TargetSnapshot[]>(snapKey);
          const list: TargetSnapshot[] = Array.isArray(existing?.data) ? [...existing.data] : [];
          const nextSnap: TargetSnapshot = {
            date: parsed.updatedAt,
            price: parsed.currentPrice,
            targetPrice: parsed.targetMeanPrice,
          };
          const idx = list.findIndex((s) => s.date === nextSnap.date);
          if (idx >= 0) list[idx] = nextSnap;
          else list.push(nextSnap);
          const trimmed = list.sort((a, b) => a.date.localeCompare(b.date)).slice(-365);
          await refreshFundamentalsCache(snapKey, async () => trimmed);

          // Overlay accumulated SQLite snapshots onto nearest weekly bar (within 6 days) so Tue–Fri snapshots are preserved
          if (trimmed.length > 0 && Array.isArray(parsed.series)) {
            const snapTimestamps = trimmed.map((s) => ({
              ms: Date.parse(`${s.date}T00:00:00Z`),
              targetPrice: s.targetPrice,
            }));
            const SIX_DAYS_MS = 6 * 24 * 60 * 60_000;
            parsed.series = parsed.series.map((pt) => {
              const ptMs = Date.parse(`${pt.date}T00:00:00Z`);
              if (!Number.isFinite(ptMs)) return pt;
              let bestSnap: { diff: number; targetPrice: number } | null = null;
              for (const s of snapTimestamps) {
                const diff = Math.abs(s.ms - ptMs);
                if (diff <= SIX_DAYS_MS && (!bestSnap || diff < bestSnap.diff)) {
                  bestSnap = { diff, targetPrice: s.targetPrice };
                }
              }
              return bestSnap ? { ...pt, targetPrice: bestSnap.targetPrice } : pt;
            });
          }
        } catch {
          // Snapshot accumulation is best-effort
        }
      }

      return parsed;
    });

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { error: "No se pudo cargar el consenso de analistas. Reintenta en unos instantes." },
      { status: 502 }
    );
  }
}
