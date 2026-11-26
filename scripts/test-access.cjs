const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const { NextRequest } = require("next/server");
const loaded = {};
const source = fs.readFileSync("src/middleware.ts", "utf8");
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: loaded, require, process, crypto: globalThis.crypto, TextEncoder, Uint8Array, atob, Promise });
const { middleware } = loaded;
const request = auth => new NextRequest("http://localhost/api/portfolio", {
  headers: auth ? { Authorization: `Basic ${Buffer.from(auth).toString("base64")}` } : {},
});
const previous = {
  NODE_ENV: process.env.NODE_ENV,
  APP_ACCESS_USER: process.env.APP_ACCESS_USER,
  APP_ACCESS_PASSWORD: process.env.APP_ACCESS_PASSWORD,
};
(async () => {
  try {
    process.env.NODE_ENV = "production";
    delete process.env.APP_ACCESS_USER;
    delete process.env.APP_ACCESS_PASSWORD;
    assert.equal((await middleware(request())).status, 503);
    process.env.APP_ACCESS_USER = "owner";
    process.env.APP_ACCESS_PASSWORD = "a-long-isolated-test-password";
    const denied = await middleware(request("owner:wrong"));
    assert.equal(denied.status, 401);
    assert.match(denied.headers.get("www-authenticate"), /Basic/);
    assert.equal((await middleware(request("owner:a-long-isolated-test-password"))).status, 200);
    console.log("PASS: acceso denegado sin configuración o con contraseña incorrecta; permitido con credenciales válidas");
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
