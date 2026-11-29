const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const loaded = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/lib/tradeActivity.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: loaded, Map, Date, Number, Intl });
const { buildTradeActivity } = loaded;

test("combina compras y ventas de ambos brokers sin atribuir FX inexistente", () => {
  const order = { id: "fill:1", type: "SELL", broker: "T212", timestamp: Date.parse("2025-01-04T10:00:00Z"),
    label: "Venta TEST · 25 €" };
  const rev = [
    { ticker: "CLOSED", date: "2025-01-03", timestamp: Date.parse("2025-01-03T15:00:00Z"), type: "SELL", totalEur: 95 },
    { ticker: "CLOSED", date: "2025-01-02", timestamp: Date.parse("2025-01-02T10:00:00Z"), type: "BUY", totalEur: 80 },
  ];
  const events = buildTradeActivity([order, order], rev);
  assert.deepEqual(Array.from(events, e => [e.broker, e.type]), [
    ["T212", "SELL"], ["REVOLUT", "SELL"], ["REVOLUT", "BUY"],
  ]);
  assert.equal(events.filter(e => e.type === "SELL").length, 2);
  assert.match(events[1].label, /95,00\s*€/);
  assert.ok(events.every(e => Number.isFinite(e.timestamp)));
});

test("la ausencia de movimientos no se sustituye con datos de posiciones", () => {
  assert.equal(buildTradeActivity([], []).length, 0);
  assert.equal(buildTradeActivity([], [{ ticker: "X", date: "invalid", timestamp: NaN, type: "BUY", totalEur: 12 }]).length, 0);
});
