const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const cp = require("node:child_process");
const ts = require("typescript");

const staged = process.argv.includes("--staged");
const head = process.argv.includes("--head");
function source(path) {
  return staged || head
    ? cp.execFileSync("git", ["show", `${head ? "HEAD" : ""}:${path}`], { encoding: "utf8" })
    : fs.readFileSync(path, "utf8");
}
function load(path, mocks) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(source(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports, require: id => mocks[id] ?? require(id),
    Date, Map, Set, Number, Math, console, fetch: mocks.fetch,
  });
  return exports;
}

const days = [];
for (let offset = 8; offset >= 1; offset--) {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  date.setHours(0, 0, 0, 0);
  if (date.getDay() !== 0 && date.getDay() !== 6) days.push(date);
}
const missing = days[2];
const key = date => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
let candles = days.filter(day => day !== missing).map(day => ({
  timestamp: day.getTime() + 12 * 3600_000, close: 100,
}));

test("Trading 212: missing daily quote is omitted rather than becoming zero profit", async () => {
  const history = load("src/lib/marketHistory.ts", {
    "./quotes": { resolveMarketSymbol: async ticker => ticker },
    "./chartPeriods": { dailyWindowDays: () => 8, sixMonthsAgo: () => new Date(0) },
    "@/lib/utils": { formatEur: n => String(n) },
    fetch: async () => new Response(JSON.stringify({ chart: { result: [{
      timestamp: candles.map(c => c.timestamp / 1000),
      indicators: { quote: [{ close: candles.map(c => c.close) }] },
    }] } })),
  });
  const transactions = [{ dateTime: new Date(days[0].getTime() - 86400_000).toISOString(), type: "DEPOSIT", amount: 100 }];
  for (const timeframe of ["W", "M", "6M"]) {
    const points = await history.buildRealPortfolioHistory(timeframe,
      [{ ticker: "TEST", currentValue: 140 }], transactions, 140, 100, 40);
    assert.ok(points.length >= 3, `${timeframe}: expected a curve`);
    assert.ok(!points.some(p => p.timestamp && key(new Date(p.timestamp)) === key(missing)),
      `${timeframe}: missing quote generated a point`);
  }
});

test("Revolut: missing daily quote is omitted rather than becoming zero profit", async () => {
  const revolut = load("src/lib/revolut.ts", {
    "@/lib/marketHistory": { getRealMarketCandles: async () => candles, getRollingTradingDays: () => days },
    "./chartPeriods": { dailyWindowDays: () => 8, sixMonthsAgo: () => new Date(0) },
    "@/lib/db": {}, "@/lib/quotes": {}, "./revolutAccounting": {}, "@/lib/utils": { formatEur: n => String(n) },
  });
  const tradeDate = new Date(days[0].getTime() - 3 * 86400_000);
  const trades = [{ ticker: "TEST", timestamp: tradeDate.getTime(), date: tradeDate.toISOString().slice(0, 10), type: "BUY", totalEur: 100 }];
  for (const timeframe of ["W", "M", "6M"]) {
    const points = await revolut.getRevolutChartPoints(timeframe, 140, 100,
      [{ ticker: "TEST", currentValue: 140 }], trades);
    assert.ok(points.length >= 3, `${timeframe}: expected a curve`);
    assert.ok(!points.some(p => p.timestamp && key(new Date(p.timestamp)) === key(missing)),
      `${timeframe}: missing quote generated a point`);
  }
});
