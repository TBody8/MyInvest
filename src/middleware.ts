import { NextRequest, NextResponse } from "next/server";

// This is a private single-owner dashboard. An unconfigured production instance
// must never expose the portfolio or mutation/API routes to the public internet.
export async function middleware(request: NextRequest) {
  const username = process.env.APP_ACCESS_USER;
  const password = process.env.APP_ACCESS_PASSWORD;
  if (!username || !password || password.length < 20) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return new NextResponse("Acceso no configurado.", {
      status: 503, headers: { "Cache-Control": "no-store" },
    });
  }

  const header = request.headers.get("authorization") || "";
  let suppliedUser = "";
  let suppliedPassword = "";
  if (header.startsWith("Basic ") && header.length < 8192) {
    try {
      const decoded = atob(header.slice(6));
      const separator = decoded.indexOf(":");
      if (separator >= 0) {
        suppliedUser = decoded.slice(0, separator);
        suppliedPassword = decoded.slice(separator + 1);
      }
    } catch { /* Invalid Basic credentials remain unauthenticated. */ }
  }
  const digest = async (value: string) =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [userHash, expectedUserHash, passHash, expectedPassHash] = await Promise.all([
    digest(suppliedUser), digest(username), digest(suppliedPassword), digest(password),
  ]);
  let difference = 0;
  for (let i = 0; i < 32; i++) {
    difference |= userHash[i] ^ expectedUserHash[i];
    difference |= passHash[i] ^ expectedPassHash[i];
  }
  if (difference !== 0) {
    return new NextResponse("Autenticación requerida.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="MyInvest", charset="UTF-8"', "Cache-Control": "no-store" },
    });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|manifest.json|sw.js).*)"],
};
