import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { getRevolutFreeCash, REVOLUT_CASH_OVERRIDE_KEY } from "@/lib/revolut";

export const dynamic = "force-dynamic";

function sameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = request.headers.get("host") || request.nextUrl.host;
    const protocol =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      request.nextUrl.protocol.replace(":", "");
    return parsed.host === host && parsed.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const info = await getRevolutFreeCash();
    return NextResponse.json(info, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[API /api/revolut/cash GET]", err);
    return NextResponse.json({ error: "No se pudo leer la liquidez de Revolut." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }
  try {
    const body = await request.json();
    const rawAmount = typeof body?.amount === "string" ? Number(body.amount.replace(",", ".")) : body?.amount;
    if (typeof rawAmount !== "number" || !Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > 1e9) {
      return NextResponse.json(
        { error: "Introduce un importe válido en EUR mayor o igual a 0." },
        { status: 400 }
      );
    }
    const amount = Number(rawAmount.toFixed(2));
    await prisma.appSetting.upsert({
      where: { key: REVOLUT_CASH_OVERRIDE_KEY },
      update: { value: JSON.stringify({ amount, updatedAt: new Date().toISOString() }) },
      create: {
        key: REVOLUT_CASH_OVERRIDE_KEY,
        value: JSON.stringify({ amount, updatedAt: new Date().toISOString() }),
      },
    });
    const info = await getRevolutFreeCash();
    return NextResponse.json(info, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[API /api/revolut/cash PUT]", err);
    return NextResponse.json({ error: "No se pudo guardar la liquidez de Revolut." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }
  try {
    await prisma.appSetting.deleteMany({ where: { key: REVOLUT_CASH_OVERRIDE_KEY } });
    const info = await getRevolutFreeCash();
    return NextResponse.json(info, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[API /api/revolut/cash DELETE]", err);
    return NextResponse.json({ error: "No se pudo restablecer la liquidez de Revolut." }, { status: 500 });
  }
}
