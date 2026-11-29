import { NextRequest, NextResponse } from "next/server";
import { accessConfigured, credentialsMatch, issueSession, sameOrigin, sessionCookieName, SESSION_MAX_AGE } from "@/lib/accessSession";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  if (!accessConfigured()) return NextResponse.json({ error: "Acceso no configurado." }, { status: 503, headers });
  if (!sameOrigin(request) || request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "Petición no permitida." }, { status: 403, headers });
  }
  try {
    if (Number(request.headers.get("content-length")) > 2048) {
      return NextResponse.json({ error: "Petición demasiado grande." }, { status: 413, headers });
    }
    const body = await request.json();
    if (typeof body?.username !== "string" || typeof body?.password !== "string"
      || body.username.length > 128 || body.password.length > 256 || typeof body.remember !== "boolean") {
      return NextResponse.json({ error: "Credenciales no válidas." }, { status: 400, headers });
    }
    if (!await credentialsMatch(body.username, body.password)) {
      return NextResponse.json({ error: "Usuario o contraseña incorrectos." }, { status: 401, headers });
    }
    const response = NextResponse.json({ ok: true }, { headers });
    response.cookies.set(sessionCookieName(), await issueSession(body.remember), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      ...(body.remember
        ? {
            maxAge: SESSION_MAX_AGE,
            expires: new Date(Date.now() + SESSION_MAX_AGE * 1000),
          }
        : {}),
    });
    return response;
  } catch {
    return NextResponse.json({ error: "No se pudo iniciar sesión." }, { status: 400, headers });
  }
}
