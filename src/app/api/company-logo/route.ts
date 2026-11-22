import { NextRequest } from "next/server";
import sharp from "sharp";

export const dynamic = "force-dynamic";
type Logo = { bytes: Uint8Array; type: string; until: number };
const cache = new Map<string, Logo>();
const pending = new Map<string, Promise<Logo>>();
const escapeXml = (s: string) => s.replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]!);

export async function GET(request: NextRequest) {
  const ticker = (request.nextUrl.searchParams.get("ticker") || "").trim().toUpperCase();
  const exchange = (request.nextUrl.searchParams.get("exchange") || "").trim().toUpperCase();
  // A single escaped initial, not arbitrary caller-provided SVG.
  const initial = Array.from((request.nextUrl.searchParams.get("initial") || ticker || "?").trim())[0] || "?";
  if (!/^[A-Z0-9][A-Z0-9.^:_-]{0,39}$/.test(ticker) || !/^[A-Z0-9 _-]{0,30}$/.test(exchange))
    return new Response("Invalid ticker", { status: 400 });
  const identity = ticker.includes(".") || ["NASDAQ", "NYSE", "AMEX", "NYSEAMERICAN", "NYSEARCA", "OTC"].includes(exchange);
  const key = `${ticker}:${exchange}:${initial}`;
  let logo = cache.get(key);
  if (!logo || logo.until <= Date.now()) {
    let job = pending.get(key);
    if (!job) {
      job = (async (): Promise<Logo> => {
        if (identity) try {
          const response = await fetch(`https://assets.parqet.com/logos/symbol/${encodeURIComponent(ticker)}`,
            { signal: AbortSignal.timeout(5000), redirect: "error", cache: "no-store" });
          const type = response.headers.get("content-type")?.split(";")[0] || "";
          // Rasterize provider SVGs: never serve third-party active SVG/HTML
          // on our own origin. Input size and output dimensions are bounded.
          if (response.ok && ["image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/x-icon"].includes(type)) {
            const reader = response.body?.getReader();
            if (reader) {
              const chunks: Uint8Array[] = [];
              let size = 0;
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.length;
                if (size > 512_000) { await reader.cancel(); throw new Error("Logo too large"); }
                chunks.push(value);
              }
              if (size) {
                const bytes = new Uint8Array(size);
                let offset = 0;
                for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
                const png = await sharp(bytes, { limitInputPixels: 4_000_000 })
                  .resize(64, 64, { fit: "inside" }).png().toBuffer();
                return { bytes: new Uint8Array(png), type: "image/png", until: Date.now() + 24 * 60 * 60_000 };
              }
            }
          }
        } catch { /* Missing logos are normal; a valid local initial follows. */ }
        return {
          bytes: new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><rect width="40" height="40" rx="8" fill="#172234"/><text x="20" y="21" text-anchor="middle" dominant-baseline="middle" fill="#7dd3fc" font-family="sans-serif" font-size="20">${escapeXml(initial)}</text></svg>`),
          type: "image/svg+xml", until: Date.now() + 6 * 60 * 60_000,
        };
      })();
      pending.set(key, job);
    }
    try {
      logo = await job;
      if (cache.size >= 500) cache.delete(cache.keys().next().value!);
      cache.set(key, logo);
    } finally { pending.delete(key); }
  }
  return new Response(logo.bytes as BodyInit, { headers: {
    "Content-Type": logo.type, "Cache-Control": "public, max-age=21600",
    "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
  } });
}
