const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const loaded = {};
const now = Date.now();
let candles = [25, 20, 15, 10, 5, 1].map((days, i) => ({
  timestamp: Math.floor((now - days * 86400_000) / 1000),
  close: 80 + i * 4,
}));
const fetchMock = async () => new Response(JSON.stringify({ chart: { result: [{
  timestamp: candles.map(c => c.timestamp),
  indicators: { quote: [{ close: candles.map(c => c.close) }] },
}] } }));
const code = ts.transpileModule(fs.readFileSync("src/lib/marketHistory.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(code, {
  exports: loaded,
  require: id => id === "./quotes" ? { resolveMarketSymbol: async ticker => ticker } : require(id),
  fetch: fetchMock, Date, Number, Map, console,
});
const { buildRealPortfolioHistory, clearCandleCache } = loaded;
const date = days => new Date(now - days * 86400_000).toISOString();
const positions = [{ ticker: "TEST", currentValue: 90, quantity: 1 }];
const transactions = [
  { id: "d1", dateTime: date(80), amount: 100, type: "DEPOSIT" },
  { id: "d2", dateTime: date(10), amount: 50, type: "DEPOSIT" },
];

test("recupera la curva mensual estimada y ancla el último punto a la valoración actual", async () => {
  const points = await buildRealPortfolioHistory("M", positions, transactions, 180, 150, 30);
  assert.ok(points.length >= 3, "el gráfico debe tener una línea, no solo un punto");
  assert.ok(points.slice(0, -1).every(point => point.estimated === true));
  assert.equal(points.at(-1).estimated, undefined);
  assert.equal(points.at(-1).totalValue, 180);
  assert.equal(points.at(-1).realProfit, 30);
  assert.ok(points.some(point => point.totalInvested === 100));
  assert.ok(points.some(point => point.totalInvested === 150));
});

test("sin cotizaciones no fabrica una curva histórica", async () => {
  candles = [];
  clearCandleCache();
  assert.equal((await buildRealPortfolioHistory("M", positions, transactions, 180, 150, 30)).length, 0);
});
