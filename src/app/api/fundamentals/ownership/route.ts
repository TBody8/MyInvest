import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { resolveMarketSymbol } from "@/lib/quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";
import { normalizeOwnership, type OwnershipData } from "@/lib/institutionalOwnership";

const execAsync = promisify(execFile);

export const dynamic = "force-dynamic";

async function fetchFromPython(symbol: string): Promise<OwnershipData> {
  const scriptPath = path.join(process.cwd(), "src/lib/get_institutional_holders.py");
  const { stdout } = await execAsync("python", [scriptPath, symbol], {
    timeout: 30000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const parsed = JSON.parse(stdout.trim()) as OwnershipData;
  return parsed;
}

export async function GET(request: NextRequest) {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(ticker)) {
    return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  }

  const emptyData = (message: string, status: OwnershipData["status"] = "unavailable"): OwnershipData =>
      ({
        status,
        message,
        history: [],
        warnings: [],
        source: "SEC 13F / N-PORT",
        retrievedAt: new Date().toISOString(),
      });
  const empty = (message: string) =>
    NextResponse.json(emptyData(message), { headers: { "Cache-Control": "no-store" } });

  try {
    const symbol = await resolveMarketSymbol(ticker);
    if (!/^[A-Z][A-Z0-9-]{0,14}$/.test(symbol)) {
      return empty("N/D: esta integración de 13F no tiene una correspondencia verificada para este mercado.");
    }

    // v2 could cache a serialized NextResponse instead of OwnershipData.
    const key = `ownership-unified-v3:${symbol}`;
    const cached = await readFundamentalsCache<OwnershipData>(key);
    if (cached && Date.now() - cached.timestamp < 24 * 60 * 60_000) {
      return NextResponse.json(cached.data, { headers: { "Cache-Control": "no-store" } });
    }

    const data = await refreshFundamentalsCache(key, async () => {
      // 1. Si hay clave configurada en el servidor, intentamos Equibles primero
      const equiblesKey = process.env.EQUIBLES_API_KEY?.trim();
      if (equiblesKey && equiblesKey.length > 20) {
        try {
          const get = async (endpoint: string) => {
            const response = await fetch(
              `https://api.equibles.com/v1/stocks/${encodeURIComponent(symbol)}/${endpoint}`,
              {
                headers: { Authorization: `Bearer ${equiblesKey}` },
                signal: AbortSignal.timeout(10000),
                cache: "no-store",
              }
            );
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
          };

          const responses = await Promise.allSettled([
            get("institutional-ownership?periods=8"),
            get("holder-mix?dimension=fundtype&periods=8"),
            get("ownership-signals?holders=1&peers=1"),
          ]);

          if (responses.some((r) => r.status === "fulfilled")) {
            const value = (index: number) =>
              responses[index].status === "fulfilled" ? responses[index].value : null;
            const result = normalizeOwnership(value(0), value(1), value(2));
            if (result.status === "available") {
              // Enriquecer con tenedores si es posible
              try {
                const pyData = await fetchFromPython(symbol);
                result.topHolders = pyData.topHolders;
                result.superinvestors = pyData.superinvestors;
                result.mutualFunds = pyData.mutualFunds;
                if (result.signals && pyData.signals?.insidersPct !== undefined) {
                  result.signals.insidersPct = pyData.signals.insidersPct;
                  result.signals.institutionsCount = pyData.signals.institutionsCount;
                }
              } catch {
                // Ignore python error if Equibles succeeded
              }
              return result;
            }
          }
        } catch (equiblesErr) {
          console.warn("[Equibles failed, activating SEC/yfinance fallback]:", equiblesErr instanceof Error ? equiblesErr.message : "Error");
        }
      }

      // 2. Fallback transparente y robusto a través de Python (SEC 13F / N-PORT)
      const pyResult = await fetchFromPython(symbol);
      if (pyResult.status === "available") {
        return pyResult;
      }

      return emptyData("No se encontraron registros de propiedad institucional para este activo.");
    });

    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.warn("[Institutional ownership error]", error instanceof Error ? error.message : "Error");
    // Fallback de emergencia a Python directo
    try {
      const symbol = await resolveMarketSymbol(ticker);
      const pyResult = await fetchFromPython(symbol);
      return NextResponse.json(pyResult, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return NextResponse.json(
        { error: "No se pudo consultar la propiedad institucional. Comprueba el ticker y la conexión." },
        { status: 502 }
      );
    }
  }
}
