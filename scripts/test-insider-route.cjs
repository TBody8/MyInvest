const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), ts = require("typescript");
function harness() {
  const calls = [];
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/app/api/fundamentals/insiders/route.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, require: id => id === "next/server" ? { NextResponse: Response } : {
      loadInsiderTrading: async (...args) => {
        calls.push(args);
        return { ticker: args[0], summary: null, transactions: [], timeline: [], coverage: { status: "unavailable" } };
      },
    },
  });
  return { get: query => exports.GET({ nextUrl: new URL(`http://localhost/api/fundamentals/insiders?${query}`) }), calls };
}
test("insider API rejects unknown source instead of silently substituting insiders", async () => {
  const { get, calls } = harness();
  assert.equal((await get("ticker=AAPL&source=unknown")).status, 400);
  assert.equal(calls.length, 0);
});
test("insider API bounds periods and validates symbols", async () => {
  const { get, calls } = harness();
  for (const query of ["ticker=AAPL&period=max", "ticker=AAPL&period=../../../", "ticker=%3Bbad"]) {
    assert.equal((await get(query)).status, 400);
  }
  assert.equal(calls.length, 0);
});
test("unavailable congress coverage is explicitly returned without zero-valued summary", async () => {
  const { get, calls } = harness();
  const response = await get("ticker=NVDA&source=congress&period=2y");
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.coverage.status, "unavailable");
  assert.equal(data.summary, null);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(calls[0].join(","), "NVDA,2y,congress");
});
