export const SESSION_DAYS = 30;
export const SESSION_MAX_AGE = SESSION_DAYS * 24 * 60 * 60;
const SHORT_SESSION_AGE = 12 * 60 * 60;
const encoder = new TextEncoder();

export function accessConfigured() {
  return Boolean(process.env.APP_ACCESS_USER && process.env.APP_ACCESS_PASSWORD
    && process.env.APP_ACCESS_PASSWORD.length >= 20);
}

export function sessionCookieName() {
  return process.env.NODE_ENV === "production" ? "__Host-myinvest-session" : "myinvest-session";
}

async function sessionKey() {
  const material = `myinvest-session-v1:${process.env.APP_ACCESS_USER}:${process.env.APP_ACCESS_PASSWORD}`;
  return crypto.subtle.importKey("raw", encoder.encode(material), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

async function signature(value: string) {
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", await sessionKey(), encoder.encode(value))));
}

export async function credentialsMatch(username: string, password: string) {
  if (!accessConfigured()) return false;
  const values = [username, process.env.APP_ACCESS_USER!, password, process.env.APP_ACCESS_PASSWORD!];
  const hashes = await Promise.all(values.map(async value =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)))));
  let difference = 0;
  for (let i = 0; i < 32; i++) {
    difference |= hashes[0][i] ^ hashes[1][i];
    difference |= hashes[2][i] ^ hashes[3][i];
  }
  return difference === 0;
}

export async function issueSession(remember: boolean, now = Date.now()) {
  if (!accessConfigured()) throw new Error("Acceso no configurado");
  const expiry = now + (remember ? SESSION_MAX_AGE : SHORT_SESSION_AGE) * 1000;
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  const body = `v1.${expiry}.${nonce}`;
  return `${body}.${await signature(body)}`;
}

export async function validSession(token: string | undefined, now = Date.now()) {
  if (!accessConfigured() || !token || token.length > 128) return false;
  const match = /^v1\.(\d{13})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  if (!match) return false;
  const expiry = Number(match[1]);
  if (expiry <= now || expiry > now + SESSION_MAX_AGE * 1000) return false;
  const body = `v1.${match[1]}.${match[2]}`;
  const expected = await signature(body);
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ match[3].charCodeAt(i);
  return difference === 0;
}

export function requestOrigin(request: { headers: Headers; nextUrl: URL }) {
  const host = request.headers.get("host") || request.nextUrl.host;
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim()
    || request.nextUrl.protocol.replace(":", "");
  if (protocol !== "https" && protocol !== "http") return null;
  return `${protocol}://${host}`;
}

export function sameOrigin(request: { headers: Headers; nextUrl: URL }) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === requestOrigin(request));
}
