const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { NextRequest } = require("next/server");

const root = path.resolve(__dirname, "..");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return originalResolve.call(this, name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : name, ...args);
};
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(
  fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);

const { middleware } = require("../src/middleware.ts");
const { POST: login } = require("../src/app/api/auth/login/route.ts");
const { POST: logout } = require("../src/app/api/auth/logout/route.ts");
const { sessionCookieName, issueSession, validSession, SESSION_MAX_AGE } = require("../src/lib/accessSession.ts");
const previous = {
  NODE_ENV: process.env.NODE_ENV,
  APP_ACCESS_USER: process.env.APP_ACCESS_USER,
  APP_ACCESS_PASSWORD: process.env.APP_ACCESS_PASSWORD,
};
const makeRequest = (pathname, { cookie, origin = "http://localhost", method = "GET", body } = {}) => new NextRequest(
  `http://localhost${pathname}`, {
    method,
    headers: {
      Host: "localhost", ...(method === "POST" ? { Origin: origin, "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: `${sessionCookieName()}=${cookie}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

(async () => {
  try {
    process.env.NODE_ENV = "production";
    delete process.env.APP_ACCESS_USER;
    delete process.env.APP_ACCESS_PASSWORD;
    assert.equal((await middleware(makeRequest("/"))).status, 503);
    process.env.APP_ACCESS_USER = "owner";
    process.env.APP_ACCESS_PASSWORD = "a-long-isolated-test-password";
    assert.equal((await middleware(makeRequest("/"))).status, 307);
    assert.match((await middleware(makeRequest("/"))).headers.get("location"), /\/login$/);
    assert.equal((await middleware(makeRequest("/api/money-plan"))).status, 401);
    assert.equal((await middleware(makeRequest("/login"))).status, 200);
    const wrong = await login(makeRequest("/api/auth/login", {
      method: "POST", body: { username: "owner", password: "wrong", remember: true },
    }));
    assert.equal(wrong.status, 401);
    assert.equal(wrong.headers.get("set-cookie"), null);
    assert.equal((await login(makeRequest("/api/auth/login", {
      method: "POST", origin: "http://other.example",
      body: { username: "owner", password: process.env.APP_ACCESS_PASSWORD, remember: true },
    }))).status, 403);
    const result = await login(makeRequest("/api/auth/login", {
      method: "POST", body: { username: "owner", password: process.env.APP_ACCESS_PASSWORD, remember: true },
    }));
    assert.equal(result.status, 200);
    const setCookie = result.headers.get("set-cookie");
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.match(setCookie, new RegExp(`Max-Age=${SESSION_MAX_AGE}`));
    assert.match(setCookie, /Expires=/i);
    const token = result.cookies.get(sessionCookieName()).value;
    assert.equal(await validSession(token), true);
    const protectedResponse = await middleware(makeRequest("/api/money-plan", { cookie: token }));
    assert.equal(protectedResponse.status, 200);
    assert.equal(protectedResponse.headers.get("cache-control"), "private, no-store");
    assert.equal((await middleware(makeRequest("/login", { cookie: token }))).status, 307);
    assert.equal(await validSession(`${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`), false);
    assert.equal(await validSession(token, Date.now() + (SESSION_MAX_AGE + 1) * 1000), false);
    const short = await login(makeRequest("/api/auth/login", {
      method: "POST", body: { username: "owner", password: process.env.APP_ACCESS_PASSWORD, remember: false },
    }));
    assert.doesNotMatch(short.headers.get("set-cookie"), /Max-Age|Expires=/i);
    const shortToken = short.cookies.get(sessionCookieName()).value;
    assert.equal(await validSession(shortToken, Date.now() + 13 * 60 * 60 * 1000), false);
    assert.equal((await logout(makeRequest("/api/auth/logout", {
      method: "POST", origin: "http://other.example",
    }))).status, 403);
    const loggedOut = await logout(makeRequest("/api/auth/logout", { method: "POST", cookie: token }));
    assert.equal(loggedOut.status, 200);
    assert.match(loggedOut.headers.get("set-cookie"), /Max-Age=0/);
    process.env.APP_ACCESS_PASSWORD = "a-different-isolated-test-password";
    assert.equal(await validSession(token), false);
    assert.equal((await middleware(makeRequest("/", { cookie: token }))).status, 307);
    assert.match(await issueSession(true), /^v1\./);
    console.log("PASS: login, 30 días, sesión corta, cookie protegida, caducidad, origen, cierre y rotación de clave");
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
