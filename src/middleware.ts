import { NextRequest, NextResponse } from "next/server";
import { accessConfigured, requestOrigin, sessionCookieName, validSession } from "@/lib/accessSession";

export async function middleware(request: NextRequest) {
  if (!accessConfigured()) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Acceso no configurado.", {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }

  const pathname = request.nextUrl.pathname;
  if (pathname === "/api/auth/login" || pathname === "/api/auth/logout") return NextResponse.next();

  const authenticated = await validSession(request.cookies.get(sessionCookieName())?.value);
  const browserOrigin = requestOrigin(request);
  if (pathname === "/login") {
    return authenticated ? NextResponse.redirect(new URL("/", browserOrigin || request.url)) : NextResponse.next();
  }
  if (authenticated) {
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sesión caducada. Vuelve a iniciar sesión." },
      { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.redirect(new URL("/login", browserOrigin || request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.json|sw.js).*)"],
};
