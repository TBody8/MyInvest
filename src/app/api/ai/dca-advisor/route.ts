import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// The previous prompt demanded precise entry/exit levels, ROIC and analyst
// consensus without supplying any sourced observations. A language model
// cannot verify these figures; do not serve them as investment advice.
export async function POST(): Promise<NextResponse> {
  return NextResponse.json(
    { error: "Asistente de asignación no disponible: faltan datos verificables para sus recomendaciones." },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}
