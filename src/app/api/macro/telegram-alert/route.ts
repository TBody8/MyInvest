import { NextRequest, NextResponse } from "next/server";
import {
  getTelegramConfigStatus,
  redactSecrets,
  runDailyTelegramRadarAlerts,
} from "@/lib/telegramRadarAlerts";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

// Rate-limit ligero en memoria para envíos manuales (evitar spam accidental)
let lastManualCallAt = 0;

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
  return NextResponse.json(getTelegramConfigStatus(), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }

  const now = Date.now();
  if (now - lastManualCallAt < 4000) {
    return NextResponse.json(
      { error: "Espera unos segundos antes de enviar otra alerta." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }
  lastManualCallAt = now;

  const status = getTelegramConfigStatus();
  if (!status.configured) {
    return NextResponse.json(
      {
        error:
          "Configura TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en tu .env / Dokploy para activar los avisos.",
        status,
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const ticker =
      typeof body?.ticker === "string" && /^[A-Z0-9.-]{1,10}$/i.test(body.ticker.trim())
        ? body.ticker.trim().toUpperCase()
        : undefined;

    const result = await runDailyTelegramRadarAlerts({
      specificTicker: ticker,
      forceManual: !ticker,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const safeMsg = redactSecrets(err instanceof Error ? err.message : "Error desconocido");
    console.error("[Telegram Radar Alert] Error:", safeMsg);
    return NextResponse.json(
      { error: "No se pudo completar el envío a Telegram. Revisa la conexión o el token." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
