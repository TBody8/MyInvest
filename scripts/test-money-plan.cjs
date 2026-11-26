const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return originalResolve.call(this, name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : name, ...args);
};
require.extensions[".ts"] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, filename);
const directory = fs.mkdtempSync(path.join(os.tmpdir(), "money-plan-test-"));
process.env.DATABASE_URL = `file:${path.join(directory, "isolated.db").replaceAll("\\", "/")}`;
const prisma = require("../src/lib/db.ts").default;
const { GET, POST, DELETE } = require("../src/app/api/money-plan/route.ts");
const { targetAllocation, newMoneyPlanId, MONEY_PLAN_KEY } = require("../src/lib/moneyPlan.ts");
const { NextRequest } = require("next/server");
const request = (method, body, options = {}) => new NextRequest(options.url || "http://localhost/api/money-plan", {
  method, headers: { "Content-Type": "application/json", ...options.headers }, body: JSON.stringify(body),
});

(async () => {
  try {
    const databases = await prisma.$queryRawUnsafe("PRAGMA database_list");
    assert.equal(path.resolve(databases.find(db => db.name === "main").file), path.resolve(directory, "isolated.db"));
    await prisma.$executeRawUnsafe("CREATE TABLE AppSetting (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt DATETIME NOT NULL)");
    const blank = await (await GET()).json();
    assert.deepEqual(blank, { version: 0, entries: [] });
    const fallbackId = newMoneyPlanId({
      getRandomValues: array => { array.fill(0xab); return array; },
    });
    assert.match(fallbackId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(newMoneyPlanId({ randomUUID: () => "native-uuid", getRandomValues: () => { throw new Error("fallback used"); } }), "native-uuid");
    const target = targetAllocation(100_000);
    assert.deepEqual(target, { reserveCents: 20_000, shortSharesCents: 0, shortCashCents: 16_000, floorCents: 38_400, convictionCents: 25_600 });
    const entry = { date: new Date().toISOString().slice(0, 10), note: "Primera aportación",
      investCents: 100_000, separateCashCents: 30_000, ...target };
    const proxied = {
      url: "http://0.0.0.0:3000/api/money-plan",
      headers: { Host: "localhost:3000", Origin: "http://localhost:3000" },
    };
    assert.equal((await POST(request("POST", { version: 0, entry }, {
      ...proxied, headers: { ...proxied.headers, Origin: "http://malicioso.example" },
    }))).status, 403);
    assert.equal((await POST(request("POST", { version: 0, entry }, {
      ...proxied, headers: { ...proxied.headers, "Sec-Fetch-Site": "cross-site" },
    }))).status, 403);
    assert.equal((await POST(request("POST", { version: 0, entry }, {
      ...proxied, headers: { ...proxied.headers, "Content-Type": "text/plain" },
    }))).status, 403);
    assert.equal((await POST(request("POST", { version: 0, entry: { ...entry, floorCents: 0 } }))).status, 400);
    const firstResponse = await POST(request("POST", { version: 0, entry }, proxied));
    assert.equal(firstResponse.status, 200, await firstResponse.clone().text());
    const first = await firstResponse.json();
    assert.equal(first.version, 1);
    assert.equal(first.entries[0].investCents, 100_000);
    assert.equal((await POST(request("POST", { version: 0, entry }))).status, 409);
    const update = { ...first.entries[0], shortCashCents: 10_000, shortSharesCents: 6_000 };
    const edited = await (await POST(request("POST", { version: 1, entry: update }))).json();
    assert.equal(edited.entries.length, 1);
    assert.equal(edited.entries[0].shortSharesCents, 6_000);
    assert.equal((await GET()).headers.get("cache-control"), "no-store");
    assert.equal((await DELETE(request("DELETE", { version: 2, id: update.id }, {
      ...proxied, headers: { ...proxied.headers, Origin: "http://malicioso.example" },
    }))).status, 403);
    const deleted = await (await DELETE(request("DELETE", { version: 2, id: update.id }, proxied))).json();
    assert.equal(deleted.entries.length, 0);
    assert.equal((await prisma.appSetting.findUnique({ where: { key: MONEY_PLAN_KEY } })).value.includes("Primera aportación"), false);
    console.log("PASS: SQLite temporal; objetivo, validación, alta, edición, conflicto y eliminación");
  } finally {
    await prisma.$disconnect();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
