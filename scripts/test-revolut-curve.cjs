const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const days = [];
for (let offset = 8; offset >= 1; offset--) {
  const date = new Date();
  date.setDate(date.getDate() - offset);
  date.setHours(0, 0, 0, 0);
  if (date.getDay() !== 0 && date.getDay() !== 6) days.push(date);
}
const missing = days[2];
const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const closes = days.filter(day => day !== missing).map(day => ({
  timestamp: day.getTime() + 12 * 3600_000, close: 100,
}));
let candles = closes;
const code = ts.transpileModule(fs.readFileSync("src/lib/revolut.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
const exported = {};
vm.runInNewContext(code, {
  exports: exported, Date, Map, Set, Number, Math, console,
  require: id => {
    if (id === "@/lib/marketHistory") return {
      getRealMarketCandles: async () => candles,
      getRollingTradingDays: () => days,
    };
    if (id === "./chartPeriods") return { dailyWindowDays: () => 8, sixMonthsAgo: () => new Date(0) };
    if (id === "@/lib/db" || id === "@/lib/quotes" || id === "./revolutAccounting" || id === "@/lib/utils") return {};
    return require(id);
  },
});

test("una cotización ausente no produce picos de beneficio en Revolut", async () => {
  const tradeDate = new Date(days[0]);
  tradeDate.setDate(tradeDate.getDate() - 3);
  const trades = [{ ticker: "TEST", timestamp: tradeDate.getTime(), date: dateKey(tradeDate), type: "BUY", totalEur: 100 }];
  for (const timeframe of ["W", "M", "6M"]) {
    const points = await exported.getRevolutChartPoints(timeframe, 140, 100,
      [{ ticker: "TEST", currentValue: 140 }], trades);
    assert.ok(points.length >= 3, `${timeframe}: faltan datos para la curva`);
    assert.equal(points.some(p => dateKey(new Date(p.timestamp)) === dateKey(missing)), false);
    assert.ok(points.every(p => p.realProfit === 40 && p.totalInvested === 100),
      `${timeframe}: la cotización ausente ha modificado el resultado`);
  }
});

test("sin cotizaciones Revolut no fabrica valoraciones pasadas", async () => {
  candles = [];
  const points = await exported.getRevolutChartPoints("6M", 140, 100,
    [{ ticker: "TEST", currentValue: 140 }], [], 100);
  assert.equal(points.length, 0);
});
