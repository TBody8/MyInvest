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

const { parseTradingStatement } = moduleObject.exports;
function statement(value) {
  return `Date;Ticker;Type;Quantity;Total Amount;Currency;FX\n2026-11-01;AAPL;BUY;1;${value};EUR;1`;
}
assert.equal(parseTradingStatement(statement("1.234,56")).get("AAPL").averagePrice, 1234.56);
assert.equal(parseTradingStatement(statement("1,234.56")).get("AAPL").averagePrice, 1234.56);
assert.equal(parseTradingStatement(statement("1234,56")).get("AAPL").averagePrice, 1234.56);
assert.throws(() => parseTradingStatement(statement("1.23,456")), /inválidos/);
console.log("CSV: importes europeos y estadounidenses validados.");
