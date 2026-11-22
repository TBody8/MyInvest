const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
function load(file, overrides = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { exports, require, Date, Map, Set, Intl, console, ...overrides });
  return exports;
}
const { normalizeOrderFills } = load("src/lib/t212Orders.ts");
const { attachChartEvents, EVENT_COLORS } = load("src/lib/chartEvents.ts");
const { fundamentalsVersion } = load("src/lib/fundamentalsVersion.ts");
const fill = (side, id, timestamp, netValue = 24.51) => ({
  order: { side, ticker: "CVX_US_EQ", status: "FILLED" },
  fill: { id, type: "TRADE", quantity: side === "SELL" ? -0.13 : 0.13, filledAt: timestamp, walletImpact: { currency: "EUR", netValue } },
});
test("real T212 shapes: two sales, cancelled stops excluded, duplicates removed", () => {
  const cvx = fill("SELL", 1, "2026-11-18T20:59:42Z");
  const lly = fill("SELL", 2, "2026-11-12T13:25:23Z", 26.85);
  lly.order.ticker = "LLY_US_EQ";
  const events = normalizeOrderFills([cvx, lly, cvx, { order: { side: "SELL", status: "CANCELLED" } }]);
  assert.equal(events.length, 2);
  assert.ok(events.every(e => e.type === "SELL"));
  assert.match(events[0].label, /LLY/);
  assert.match(events[1].label, /24,51/);
  const foreign = fill("BUY", 3, "2026-11-12T13:25:23Z");
  foreign.fill.walletImpact.currency = "USD";
  assert.ok(!normalizeOrderFills([foreign])[0].label.includes("€"));
});
const point = (date) => ({
  timestamp: new Date(`${date}T12:00:00`).getTime(), date, fullDate: date,
  realProfit: 5, realProfitPct: 5, totalInvested: 100, totalValue: 105,
});
const event = (id, type, date) => ({
  id, type, broker: "T212", timestamp: new Date(date).getTime(), label: `${type} ${date}`,
});
test("deposit, buy and both sales coexist in monthly chart; no amount changes", () => {
  const points = [point("2026-11-15")];
  const events = [
    event("d", "DEPOSIT", "2026-11-06T10:00:00"), event("b", "BUY", "2026-11-06T11:00:00"),
    event("s1", "SELL", "2026-11-12T13:25:23"), event("s2", "SELL", "2026-11-18T20:59:42"),
  ];
  const result = attachChartEvents(points, [...events, events[0]], "ALL", new Date("2026-11-22T20:00:00").getTime());
  assert.equal(result[0].tradeEvents.length, 4);
  assert.equal(result[0].totalValue, 105);
  assert.equal(result[0].tradeEvents.filter(e => e.type === "SELL").length, 2);
  assert.equal(EVENT_COLORS.DEPOSIT, "#1e40af");
  assert.notEqual(EVENT_COLORS.BUY, EVENT_COLORS.SELL);
});
test("intraday retains executions but excludes other sessions and future orders", () => {
  const points = [point("2026-11-18"), { ...point("2026-11-18"), timestamp: new Date("2026-11-18T21:00:00").getTime() }];
  const events = [event("s", "SELL", "2026-11-18T20:59:42"), event("old", "SELL", "2026-11-12T13:25:23"), event("future", "BUY", "2027-01-01T10:00:00")];
  const result = attachChartEvents(points, events, "D", new Date("2026-11-22").getTime());
  assert.equal(result.flatMap(p => p.tradeEvents).length, 1);
  assert.equal(result[1].tradeEvents[0].id, "s");
});
test("non-trading day deposits retain actual date and are not dropped", () => {
  const result = attachChartEvents([point("2026-11-20")], [event("weekend", "DEPOSIT", "2026-11-21T10:00:00")], "W", new Date("2026-11-22").getTime());
  assert.equal(result[0].tradeEvents[0].id, "weekend");
  assert.match(result[0].tradeEvents[0].label, /2026-11-21/);
});
test("AI/web financial version ignores retrieval dates but detects changed accounts, period and company", () => {
  const data = { profile: { symbol: "AAPL", currency: "USD" }, history: [{ revenue: 100 }], valuation: {}, periodType: "annual", retrievedAt: "old" };
  const version = fundamentalsVersion(data);
  assert.equal(fundamentalsVersion({ ...data, retrievedAt: "new", cacheStale: true }), version);
  assert.equal(fundamentalsVersion({ ...data, profile: { currency: "USD", symbol: "AAPL" } }), version);
  assert.notEqual(fundamentalsVersion({ ...data, history: [{ revenue: 101 }] }), version);
  assert.notEqual(fundamentalsVersion({ ...data, periodType: "quarterly" }), version);
  assert.notEqual(fundamentalsVersion({ ...data, profile: { symbol: "MSFT", currency: "USD" } }), version);
});

test("order loader paginates, coalesces concurrent calls and caches only complete history", async () => {
  let calls = 0;
  const trading = load("src/lib/trading212.ts", {
    process: { env: { T212_API_KEY: "test" } }, Buffer, AbortController, setTimeout, clearTimeout,
    require: id => id === "./t212Orders" ? { normalizeOrderFills } : {},
    fetch: async url => {
      calls++;
      const second = url.includes("cursor=");
      return { ok: true, status: 200, json: async () => ({
        items: [fill("SELL", second ? 2 : 1, "2026-11-18T20:59:42Z")],
        nextPagePath: second ? null : "/api/v0/equity/history/orders?limit=50&cursor=older",
      }) };
    },
  });
  const [a, b] = await Promise.all([trading.getOrderEvents(), trading.getOrderEvents()]);
  assert.equal(calls, 2);
  assert.equal(a.length, 2);
  assert.equal(a, b);
  await trading.getOrderEvents();
  assert.equal(calls, 2);
  await trading.getOrderEvents(true);
  assert.equal(calls, 4);
});

test("invalid order pagination is rejected instead of silently presenting partial fills", async () => {
  const trading = load("src/lib/trading212.ts", {
    process: { env: { T212_API_KEY: "test" } }, Buffer, AbortController, setTimeout, clearTimeout,
    require: id => id === "./t212Orders" ? { normalizeOrderFills } : {},
    fetch: async () => ({ ok: true, status: 200, json: async () => ({
      items: [fill("SELL", 1, "2026-11-18T20:59:42Z")], nextPagePath: "https://outside.example/orders",
    }) }),
  });
  await assert.rejects(trading.getOrderEvents(), /Paginación/);
});
