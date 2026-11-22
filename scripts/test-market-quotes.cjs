const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function loadQuotes() {
  const saved = new Map();
  const requests = [];
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync("src/lib/quotes.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    exports, Date, Map, Promise, AbortSignal, encodeURIComponent,
    require: name => {
      if (name === "./db") return { appSetting: { findUnique: async ({ where }) => saved.get(where.key) || null } };
      if (name === "./marketSymbols.json") return JSON.parse(fs.readFileSync("src/lib/marketSymbols.json", "utf8"));
      throw new Error(`Unexpected dependency ${name}`);
    },
    fetch: async url => {
      requests.push(url);
      const symbol = decodeURIComponent(url.split("/chart/")[1].split("?")[0]);
      if (symbol === "MISSING") return { ok: false, status: 404 };
      return { ok: true, json: async () => ({ chart: { result: [{
        meta: { regularMarketPrice: 34, currency: "EUR", chartPreviousClose: 32, shortName: "ETF" },
      }] } }) };
    },
  });
  return { quotes: exports, saved, requests };
}

test("IS0E resolves to the verified Xetra symbol without changing the original holding ticker", async () => {
  const { quotes, requests } = loadQuotes();
  assert.equal(quotes.normalizeTicker(" is0e "), "IS0E.DE");
  const map = await quotes.fetchMultipleQuotes(["IS0E"]);
  assert.equal(map.get("IS0E").price, 34);
  assert.equal(map.get("IS0E").nativeCurrency, "EUR");
  assert.match(requests[0], /IS0E.DE/);
});

test("one provider failure does not discard other quotes or invent a price", async () => {
  const { quotes } = loadQuotes();
  const map = await quotes.fetchMultipleQuotes(["IS0E", "MISSING", "AAPL"]);
  assert.equal(map.has("IS0E"), true);
  assert.equal(map.has("AAPL"), true);
  assert.equal(map.has("MISSING"), false);
});

test("confirmed mappings persist across requests and unknown symbols are never assigned an arbitrary suffix", async () => {
  const { quotes, saved, requests } = loadQuotes();
  saved.set("market-symbol:CUSTOM", { value: "ETF.AS" });
  assert.equal(await quotes.resolveMarketSymbol("CUSTOM"), "ETF.AS");
  assert.equal(await quotes.resolveMarketSymbol("UNKNOWN"), "UNKNOWN");
  await quotes.fetchNativeQuote("CUSTOM");
  assert.match(requests[0], /ETF.AS/);
});

function loadCsv() {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync("src/lib/revolutCsv.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, {
    exports, Date, Map,
    require: () => ({ PurchaseValidationError: Error, localToday: () => "2026-11-17" }),
  });
  return exports;
}

test("CSV preserves ISIN, name, exchange and currency when supplied", () => {
  const { parseTradingStatement } = loadCsv();
  const positions = parseTradingStatement(
    "Date,Ticker,Type,Quantity,Total Amount,Currency,ISIN,Name,Exchange\n" +
    "2026-11-16,IS0E,BUY,2,68,EUR,IE00B6R52036,iShares Gold Producers,XETRA"
  );
  const holding = positions.get("IS0E");
  assert.equal(holding.quantity, 2);
  assert.equal(holding.averagePrice, 34);
  assert.equal(holding.trades[0].isin, "IE00B6R52036");
  assert.equal(holding.trades[0].exchange, "XETRA");
});

test("legacy CSV without instrument metadata is still accepted", () => {
  const { parseTradingStatement } = loadCsv();
  const positions = parseTradingStatement(
    "Date,Ticker,Type,Quantity,Total Amount,Currency\n2026-11-16,IS0E,BUY,2,68,EUR"
  );
  assert.equal(positions.get("IS0E").trades[0].isin, undefined);
});

test("CSV does not combine different ISINs under a single ticker", () => {
  const { parseTradingStatement } = loadCsv();
  assert.throws(() => parseTradingStatement(
    "Date,Ticker,Type,Quantity,Total Amount,Currency,ISIN\n" +
    "2026-11-15,SAME,BUY,1,34,EUR,IE00B6R52036\n" +
    "2026-11-16,SAME,BUY,1,34,EUR,IE00B4L5Y983"
  ), /varios ISIN/);
});

test("unpriced holdings remain visible as pending and are not valued at zero or purchase cost", async () => {
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync("src/lib/revolut.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const holdings = [
    { ticker: "IS0E", name: "Gold Producers", quantity: 2, averagePrice: 30 },
    { ticker: "UNKNOWN", name: "Pending ETF", quantity: 3, averagePrice: 50 },
  ];
  vm.runInNewContext(source, {
    exports, Date, Map, Set,
    require: name => {
      if (name === "@/lib/db") return { revolutPosition: { findMany: async () => holdings } };
      if (name === "@/lib/quotes") return { fetchMultipleQuotes: async () => new Map([
        ["IS0E", { price: 34, nativePrice: 34, nativeCurrency: "EUR", changePct: 0 }],
      ]) };
      if (name === "./revolutAccounting") return { readLedger: () => ({
        baseline: { quantity: 0, costEur: 0 }, purchases: [],
        instrument: { isin: "IE00B6R52036", currency: "EUR" },
      }) };
      return {};
    },
  });
  const pending = [];
  const priced = await exports.getRevolutPositions(pending);
  assert.equal(priced.length, 1);
  assert.equal(priced[0].currentValue, 68);
  assert.equal(priced[0].totalCost, 60);
  assert.equal(priced[0].weightPct, 100);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].ticker, "UNKNOWN");
  assert.equal(pending[0].quantity, 3);
  assert.equal(pending[0].totalCost, 150);
  assert.equal(pending[0].currentValue, undefined);
});
