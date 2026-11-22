import { NextRequest, NextResponse } from "next/server";
import { resolveMarketSymbol } from "@/lib/quotes";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";
import { normalizeOwnership, type OwnershipData } from "@/lib/institutionalOwnership";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.^_-]{0,39}$/.test(ticker)) return NextResponse.json({ error: "Ticker no válido" }, { status: 400 });
  const empty = (message: string, status: OwnershipData["status"] = "unavailable") => NextResponse.json({
    status, message, history: [], warnings: [], source: "SEC 13F / N-PORT", retrievedAt: new Date().toISOString(),
  }, { headers: { "Cache-Control": "no-store" } });
  if (!process.env.EQUIBLES_API_KEY) return empty("N/D: el histórico requiere configurar EQUIBLES_API_KEY en el servidor. No se usan los principales tenedores de Yahoo como sustituto del total.", "not_configured");
  try {
    const symbol = await resolveMarketSymbol(ticker);
    // Never silently turn a European listing into a US stock with the same name.
    if (!/^[A-Z][A-Z0-9-]{0,14}$/.test(symbol)) {
      return empty("N/D: esta integración de 13F no tiene una correspondencia verificada para este mercado. No se sustituye por otra cotización.");
    }
    const key = `ownership-equibles-v1:${symbol}`;
    const cached = await readFundamentalsCache<OwnershipData>(key);
    if (cached && Date.now() - cached.timestamp < 24 * 60 * 60_000) {
      return NextResponse.json(cached.data, { headers: { "Cache-Control": "no-store" } });
    }
    const data = await refreshFundamentalsCache(key, async () => {
      const get = async (endpoint: string) => {
        const response = await fetch(`https://api.equibles.com/v1/stocks/${encodeURIComponent(symbol)}/${endpoint}`, {
          headers: { Authorization: `Bearer ${process.env.EQUIBLES_API_KEY}` },
          signal: AbortSignal.timeout(15000), cache: "no-store",
        });
        if (!response.ok) throw new Error(`Proveedor institucional: HTTP ${response.status}`);
        return response.json();
      };
      const responses = await Promise.allSettled([
        get("institutional-ownership?periods=8"),
        get("holder-mix?dimension=fundtype&periods=8"),
        get("ownership-signals?holders=1&peers=1"),
      ]);
      if (responses.every(r => r.status === "rejected")) throw new Error("Sin acceso a las series institucionales");
      const value = (index: number) => responses[index].status === "fulfilled" ? responses[index].value : null;
      const result = normalizeOwnership(value(0), value(1), value(2));
      const names = ["Histórico de gestores 13F", "Histórico de fondos registrados", "Porcentajes y concentración"];
      result.warnings = responses.flatMap((r, i) => r.status === "rejected" ? [`${names[i]}: no disponible con la cobertura o permisos actuales.`] : []);
      if (result.status === "unavailable") result.message = "N/D: el proveedor no ofrece una serie comparable para este instrumento.";
      return result;
    });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.warn("[Institutional ownership]", error instanceof Error ? error.message : "Error");
    return NextResponse.json({ error: "No se pudo consultar la propiedad institucional. Comprueba la clave, permisos y cobertura del proveedor." }, { status: 502 });
  }
}
