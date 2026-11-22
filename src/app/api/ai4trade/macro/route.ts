import { NextResponse } from "next/server";
import { getMacroRegime } from "@/lib/ai4trade";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getMacroRegime();
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Error al obtener datos macroeconómicos" },
      { status: 500 }
    );
  }
}
