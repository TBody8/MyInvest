const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync("src/lib/revolutCsv.ts", "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
class PurchaseValidationError extends Error {}
const moduleObject = { exports: {} };
vm.runInNewContext(compiled, {
  module: moduleObject,
  exports: moduleObject.exports,
  require: () => ({ PurchaseValidationError, localToday: () => "2026-11-26" }),
  Map, Date, Number, String, RegExp,
}, { filename: "revolutCsv.js" });

const { parseTradingStatement, parseTradingStatementCashFlows } = moduleObject.exports;
function statement(value) {
  return `Date;Ticker;Type;Quantity;Total Amount;Currency;FX\n2026-11-01;AAPL;BUY;1;${value};EUR;1`;
}
assert.equal(parseTradingStatement(statement("1.234,56")).get("AAPL").averagePrice, 1234.56);
assert.equal(parseTradingStatement(statement("1,234.56")).get("AAPL").averagePrice, 1234.56);
assert.equal(parseTradingStatement(statement("1234,56")).get("AAPL").averagePrice, 1234.56);
assert.throws(() => parseTradingStatement(statement("1.23,456")), /inválidos/);

// Cash top-ups and withdrawals parsing (EUR + USD converted via FX)
const cashCsv = [
  "Date,Ticker,Type,Quantity,Total Amount,Currency,FX Rate",
  "2026-11-01T10:00:00Z,,CASH TOP-UP,,500.00,EUR,1",
  "2026-11-02T10:00:00Z,AAPL,BUY - MARKET,1,200.00,EUR,1",
  "2026-11-03T12:00:00Z,,CASH TOP-UP,,110.00,USD,1.10",
  "2026-11-04T15:30:00Z,,CASH WITHDRAWAL,,-50.00,EUR,1",
].join("\n");
const flows = parseTradingStatementCashFlows(cashCsv);
assert.equal(flows.length, 3);
assert.equal(flows[0].type, "DEPOSIT");
assert.equal(flows[0].amountEur, 500);
assert.equal(flows[1].type, "DEPOSIT");
assert.equal(flows[1].amountEur, 100);
assert.equal(flows[2].type, "WITHDRAW");
assert.equal(flows[2].amountEur, -50);

// STOCK SPLIT reconciliation (like 6AQQ 60:1 split in Revolut CSV)
const splitCsv = [
  "Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate",
  "2026-06-12T13:37:32Z,6AQQ,BUY - MARKET,0.51572975,EUR 290.85,EUR 150,EUR,1.0000",
  "2026-10-27T19:11:13Z,6AQQ,BUY - MARKET,0.08204876,EUR 305.55,EUR 25.07,EUR,1.0000",
  "2026-11-03T19:20:06Z,6AQQ,BUY - MARKET,0.08643042,EUR 289.25,EUR 25,EUR,1.0000",
  "2026-11-23T14:12:41Z,6AQQ,STOCK SPLIT,40.36832687,,EUR 0,EUR,1.0000",
].join("\n");
const splitPos = parseTradingStatement(splitCsv).get("6AQQ");
assert.ok(Math.abs(splitPos.quantity - 41.0525358) < 1e-7);
assert.ok(Math.abs(splitPos.quantity * splitPos.averagePrice - 200.07) < 1e-6);
console.log("CSV: importes europeos, estadounidenses, STOCK SPLIT y cashflows validados.");
