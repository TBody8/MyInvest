import { NextRequest, NextResponse } from "next/server";
import { getTopTraderSignals } from "@/lib/ai4trade";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const limit = parseInt(searchParams.get("limit") || "10", 10);
  const ticker = searchParams.get("ticker") || undefined;

  try {
    const signals = await getTopTraderSignals(limit, ticker);
    return NextResponse.json({ signals });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Error al obtener señales de trading" },
      { status: 500 }
    );
  }
}
