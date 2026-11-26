import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import prisma from "@/lib/db";
import { emptyMoneyPlan, MONEY_PLAN_KEY, parseMoneyPlan, validateMoneyEntry, type MoneyPlan } from "@/lib/moneyPlan";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function sameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    // nextUrl may contain the internal bind address (0.0.0.0) in development.
    // Host is the address the browser actually requested.
    const host = request.headers.get("host") || request.nextUrl.host;
    const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
      || request.nextUrl.protocol.replace(":", "");
    if (!["http", "https"].includes(protocol)) return false;
    return new URL(origin).origin === `${protocol}://${host}`;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const setting = await prisma.appSetting.findUnique({ where: { key: MONEY_PLAN_KEY } });
    return NextResponse.json(parseMoneyPlan(setting?.value), { headers });
  } catch {
    return NextResponse.json({ error: "No se pudo leer el plan de dinero." }, { status: 500, headers });
  }
}

async function updatePlan(version: number, change: (plan: MoneyPlan) => MoneyPlan) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(async tx => {
        const setting = await tx.appSetting.findUnique({ where: { key: MONEY_PLAN_KEY } });
        const plan = parseMoneyPlan(setting?.value);
        if (plan.version !== version) return { error: "El plan ha cambiado. Actualiza y vuelve a intentarlo.", status: 409 };
        const next = change(plan);
        next.version = plan.version + 1;
        if (setting) {
          const updated = await tx.appSetting.updateMany({
            where: { key: MONEY_PLAN_KEY, updatedAt: setting.updatedAt },
            data: { value: JSON.stringify(next) },
          });
          if (!updated.count) return { error: "El plan ha cambiado. Actualiza y vuelve a intentarlo.", status: 409 };
        } else {
          await tx.appSetting.create({ data: { key: MONEY_PLAN_KEY, value: JSON.stringify(next) } });
        }
        return { plan: next };
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "P2002") return { error: "El plan ha cambiado. Actualiza y vuelve a intentarlo.", status: 409 };
      if (attempt < 2 && ["P2034", "P2028", "P1008"].includes(code ?? "")) continue;
      throw error;
    }
  }
  throw new Error("No se pudo guardar el plan.");
}

function response(result: { plan?: MoneyPlan; error?: string; status?: number }) {
  return result.plan
    ? NextResponse.json(result.plan, { headers })
    : NextResponse.json({ error: result.error }, { status: result.status ?? 500, headers });
}

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json"
      || !sameOrigin(request))
      return NextResponse.json({ error: "Petición no permitida." }, { status: 403, headers });
    const body = await request.json();
    if (!Number.isSafeInteger(body?.version) || body.version < 0) throw new Error("Versión no válida.");
    const entry = validateMoneyEntry({ ...body.entry, id: body.entry?.id || randomUUID() });
    return response(await updatePlan(body.version, plan => {
      const index = plan.entries.findIndex(item => item.id === entry.id);
      const entries = [...plan.entries];
      if (index < 0) {
        if (entries.length >= 500) throw new Error("Se alcanzó el límite de registros.");
        entries.push(entry);
      } else entries[index] = entry;
      return { ...plan, entries };
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Registro no válido.";
    const invalid = /no válid|no válido|demasiado|exactamente|Introduce|límite/.test(message);
    return NextResponse.json({ error: invalid ? message : "No se pudo guardar el registro." },
      { status: invalid ? 400 : 500, headers });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json"
      || !sameOrigin(request))
      return NextResponse.json({ error: "Petición no permitida." }, { status: 403, headers });
    const body = await request.json();
    if (!Number.isSafeInteger(body?.version) || body.version < 0 || typeof body?.id !== "string"
      || !/^[a-zA-Z0-9-]{8,80}$/.test(body.id))
      throw new Error("Petición no válida.");
    return response(await updatePlan(body.version, plan => {
      if (!plan.entries.some(item => item.id === body.id)) throw new Error("Registro no válido.");
      return { ...plan, entries: plan.entries.filter(item => item.id !== body.id) };
    }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Petición no válida.";
    const invalid = message === "Registro no válido." || message === "Petición no válida.";
    return NextResponse.json({ error: invalid ? message : "No se pudo eliminar el registro." },
      { status: invalid ? 400 : 500, headers });
  }
}
