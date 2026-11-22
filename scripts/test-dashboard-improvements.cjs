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
  vm.runInNewContext(code, { exports, Date, Map, Set, Promise, console, require, ...overrides });
  return exports;
}

test("6M uses calendar months with year boundaries and end-of-month clamping", () => {
  const { sixMonthsAgo } = load("src/lib/chartPeriods.ts");
  assert.equal(sixMonthsAgo(new Date(2026, 2, 31)).getTime(), new Date(2025, 8, 30).getTime());
  assert.equal(sixMonthsAgo(new Date(2026, 7, 31)).getTime(), new Date(2026, 1, 28).getTime());
  assert.equal(sixMonthsAgo(new Date(2024, 7, 31)).getTime(), new Date(2024, 1, 29).getTime());
});

test("orbital packing never repeats slots and contains bubbles, halos and simulation badges", () => {
  const { packOrbit } = load("src/lib/orbitLayout.ts");
  for (const count of [1, 4, 5, 12, 40, 100]) {
    const items = Array.from({ length: count }, (_, i) => ({ r: 20 + i % 31, isSimulatedReceiver: i % 3 === 0 }));
    const { points, radius } = packOrbit(items);
    assert.equal(new Set(points.map(p => `${p.x}:${p.y}`)).size, count);
    for (let i = 0; i < count; i++) {
      assert.ok(Math.hypot(points[i].x, points[i].y) + items[i].r + 10 < radius);
      for (let j = 0; j < i; j++) {
        assert.ok(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) > items[i].r + items[j].r + 20);
      }
    }
  }
});

test("small orbital groups are centered and evenly spaced automatically", () => {
  const { packOrbit } = load("src/lib/orbitLayout.ts");
  for (let count = 1; count <= 6; count++) {
    const items = Array.from({ length: count }, (_, i) => ({ r: 32 + i * 3 }));
    const { points } = packOrbit(items);
    assert.ok(Math.abs(points.reduce((sum, p) => sum + p.x, 0)) < 1e-8);
    assert.ok(Math.abs(points.reduce((sum, p) => sum + p.y, 0)) < 1e-8);
    const distance = Math.hypot(points[0].x, points[0].y);
    points.forEach(p => assert.ok(Math.abs(Math.hypot(p.x, p.y) - distance) < 1e-8));
  }
});

test("institutional history keeps funds separate from managers and suppresses incomplete comparisons", () => {
  const { normalizeOwnership, managerChange } = load("src/lib/institutionalOwnership.ts");
  const data = normalizeOwnership({ data: [
    { reportDate: "2026-03-31", institutions: 100, totalShares: 10000, isCombinedQuarter: false, confidentialFilers: [] },
    { reportDate: "2026-06-30", institutions: 110, totalShares: 12000, isCombinedQuarter: false, changePercent: 10, confidentialFilers: [] },
    { reportDate: "2026-09-30", institutions: 90, totalShares: 8000, isCombinedQuarter: true, changePercent: -20 },
  ] }, { fundQuarters: [{ reportDate: "2026-06-30", total: { seriesCount: 55 } }] },
  { current: { reportDate: "2026-06-30", institutionalOwnership: 0.7, topTenHolderShare: 0.4 } });
  assert.equal(data.history[0].funds, null);
  assert.equal(data.history[1].funds, 55);
  assert.equal(data.history[1].managers, 110);
  assert.equal(managerChange(data.history[1], data.history[0]), 10);
  assert.equal(managerChange(data.history[2], data.history[1]), null);
  assert.equal(data.history[2].comparableSharesChangePct, null);
  assert.equal(data.signals.institutionalPct, 70);
  assert.equal(data.signals.topTenSharePct, 40);
});

test("missing institutional data is N/D, not zero or the number of top holders", () => {
  const { normalizeOwnership } = load("src/lib/institutionalOwnership.ts");
  const data = normalizeOwnership({ data: [{ name: "Top holder", shares: 100 }] }, {}, {});
  assert.equal(data.status, "unavailable");
  assert.equal(data.history.length, 0);
});

test("fundamental cache deduplicates concurrent provider requests and survives memory misses", async () => {
  const rows = new Map();
  const cache = load("src/lib/fundamentalsCache.ts", {
    require: () => ({ appSetting: {
      findUnique: async ({ where }) => rows.get(where.key) || null,
      upsert: async ({ create }) => { rows.set(create.key, create); },
    } }),
  });
  let calls = 0;
  const provider = async () => { calls++; return { ticker: "AAPL" }; };
  await Promise.all([cache.refreshFundamentalsCache("test", provider), cache.refreshFundamentalsCache("test", provider)]);
  assert.equal(calls, 1);
  const freshModule = load("src/lib/fundamentalsCache.ts", {
    require: () => ({ appSetting: { findUnique: async ({ where }) => rows.get(where.key) || null } }),
  });
  assert.equal((await freshModule.readFundamentalsCache("test")).data.ticker, "AAPL");
});

test("6M is generated daily for both brokers and retains the current endpoint and purchase marker", async () => {
  const RealDate = Date;
  class Clock extends RealDate {
    constructor(...args) { super(...(args.length ? args : ["2026-11-17T12:00:00Z"])); }
    static now() { return new RealDate("2026-11-17T12:00:00Z").getTime(); }
  }
  const periods = load("src/lib/chartPeriods.ts", { Date: Clock });
  const market = load("src/lib/marketHistory.ts", {
    Date: Clock,
    require: name => name === "./chartPeriods" ? periods
      : name === "./quotes" ? { resolveMarketSymbol: async s => s }
      : name === "@/lib/utils" ? { formatEur: n => `${n} EUR` } : require(name),
    fetch: async () => ({ ok: true, json: async () => ({ chart: { result: [{
      timestamp: [Clock.now() / 1000], indicators: { quote: [{ close: [100] }] },
    }] } }) }),
  });
  const position = { ticker: "NVDA", currentValue: 110, quantity: 1, averagePrice: 100 };
  const depositDate = "2026-06-15";
  const t212 = await market.buildRealPortfolioHistory("6M", [position],
    [{ dateTime: `${depositDate}T12:00:00Z`, type: "DEPOSIT", amount: 100 }], 110, 100, 10);
  const revolut = load("src/lib/revolut.ts", {
    Date: Clock,
    require: name => name === "./chartPeriods" ? periods : name === "@/lib/marketHistory" ? market
      : name === "@/lib/utils" ? { formatEur: n => `${n} EUR` }
      : name === "date-fns" || name === "date-fns/locale" ? require(name) : {},
  });
  const rev = await revolut.getRevolutChartPoints("6M", 110, 100, [position],
    [{ timestamp: new Clock(2026, 5, 15).getTime(), date: depositDate, ticker: "NVDA", totalEur: 100, type: "BUY" }], 0);
  for (const points of [t212, rev]) {
    assert.ok(points.length > 100);
    assert.ok(points[0].timestamp >= periods.sixMonthsAgo(new Clock()).getTime());
    assert.equal(points.at(-1).totalValue, 110);
    assert.equal(points.at(-1).totalInvested, 100);
    assert.equal(points.at(-1).realProfit, 10);
    assert.ok(points.some(p => p.tradeEvent?.type === "BUY"));
  }
});
