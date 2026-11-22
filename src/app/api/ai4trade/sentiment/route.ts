import { NextRequest, NextResponse } from "next/server";
import { getStockIntel } from "@/lib/ai4trade";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ticker = searchParams.get("ticker");

  if (!ticker) {
    return NextResponse.json({ error: "Falta el parámetro ticker" }, { status: 400 });
  }

  try {
    const data = await getStockIntel(ticker);
    return NextResponse.json(data || { available: false, symbol: ticker });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Error al obtener sentimiento del activo" },
      { status: 500 }
    );
  }
}
