import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import {
  normalizeThesisTicker,
  parseStoredThesis,
  thesisSettingKey,
  validateThesisNotes,
} from "@/lib/investmentThesis";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function sameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = request.headers.get("host") || request.nextUrl.host;
    const protocol =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      request.nextUrl.protocol.replace(":", "");
    if (!["http", "https"].includes(protocol)) return false;
    return new URL(origin).origin === `${protocol}://${host}`;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const ticker = normalizeThesisTicker(request.nextUrl.searchParams.get("ticker"));
  if (!ticker) {
    return NextResponse.json({ error: "Ticker no válido." }, { status: 400, headers });
  }
  try {
    const setting = await prisma.appSetting.findUnique({
      where: { key: thesisSettingKey(ticker) },
    });
    const thesis = parseStoredThesis(setting?.value);
    return NextResponse.json({ ticker, thesis }, { headers });
  } catch {
    return NextResponse.json(
      { error: "No se pudo leer la tesis guardada." },
      { status: 500, headers },
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      !sameOrigin(request)
    ) {
      return NextResponse.json({ error: "Petición no permitida." }, { status: 403, headers });
    }
    const body = await request.json();
    const ticker = normalizeThesisTicker(body?.ticker);
    if (!ticker) {
      return NextResponse.json({ error: "Ticker no válido." }, { status: 400, headers });
    }
    const notes = validateThesisNotes(body?.notes);
    const updatedAt =
      typeof body?.updatedAt === "string" && Number.isFinite(Date.parse(body.updatedAt))
        ? body.updatedAt
        : new Date().toISOString();
    const payload = { notes, updatedAt };
    const key = thesisSettingKey(ticker);

    await prisma.appSetting.upsert({
      where: { key },
      update: { value: JSON.stringify(payload) },
      create: { key, value: JSON.stringify(payload) },
    });

    return NextResponse.json({ ticker, thesis: payload }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo guardar la tesis.";
    const isClientError = /no válid|debe ser texto|supera el límite/.test(message);
    return NextResponse.json(
      { error: isClientError ? message : "No se pudo guardar la tesis." },
      { status: isClientError ? 400 : 500, headers },
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (!sameOrigin(request)) {
      return NextResponse.json({ error: "Petición no permitida." }, { status: 403, headers });
    }
    const ticker = normalizeThesisTicker(request.nextUrl.searchParams.get("ticker"));
    if (!ticker) {
      return NextResponse.json({ error: "Ticker no válido." }, { status: 400, headers });
    }
    await prisma.appSetting.deleteMany({
      where: { key: thesisSettingKey(ticker) },
    });
    return NextResponse.json({ ticker, deleted: true }, { headers });
  } catch {
    return NextResponse.json(
      { error: "No se pudo eliminar la tesis." },
      { status: 500, headers },
    );
  }
}
