const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function logoRoute(fetch) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync("src/app/api/company-logo/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    exports, require, fetch, Response, URL, TextEncoder, Uint8Array, AbortSignal, Map, Date,
  });
  return query => exports.GET({ nextUrl: new URL(`http://localhost/api/company-logo?${query}`) });
}

test("missing logo returns a valid SVG with escaped initial, never upstream 404", async () => {
  const get = logoRoute(async () => new Response("", { status: 404 }));
  const response = await get("ticker=UNKNOWN&exchange=NASDAQ&initial=%3C");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/svg+xml");
  assert.ok((await response.text()).includes("&lt;</text>"));
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
});

test("logo lookup deduplicates concurrent fetches and caches missing identities", async () => {
  let requests = 0;
  const get = logoRoute(async () => { requests++; return new Response("", { status: 404 }); });
  await Promise.all(Array.from({ length: 10 }, () => get("ticker=UNKNOWN&exchange=NASDAQ&initial=U")));
  await get("ticker=UNKNOWN&exchange=NASDAQ&initial=U");
  assert.equal(requests, 1);
});

test("ambiguous non-US symbols are initials, not potentially wrong company logos", async () => {
  let requests = 0;
  const get = logoRoute(async () => { requests++; throw new Error(); });
  assert.equal((await get("ticker=ABC&exchange=TSX&initial=A")).status, 200);
  assert.equal(requests, 0);
});

test("remote SVG is rasterized and not served as active third-party content", async () => {
  const get = logoRoute(async () => new Response(
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="red"/></svg>',
    { headers: { "Content-Type": "image/svg+xml" } },
  ));
  const response = await get("ticker=AAPL&exchange=NASDAQ&initial=A");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.deepEqual(Array.from(new Uint8Array(await response.arrayBuffer()).slice(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
});

test("unsafe input never becomes an upstream URL", async () => {
  const get = logoRoute(async () => { throw new Error("Must not fetch"); });
  assert.equal((await get("ticker=..%2F..%2Fexample&exchange=NASDAQ")).status, 400);
});

test("unexpected provider HTML becomes an initial", async () => {
  const get = logoRoute(async () => new Response("<script>bad()</script>", { headers: { "Content-Type": "text/html" } }));
  const response = await get("ticker=AAPL&exchange=NASDAQ&initial=A");
  assert.equal(response.headers.get("content-type"), "image/svg+xml");
  assert.ok(!(await response.text()).includes("<script>"));
});

test("oversized images and provider errors safely fall back", async () => {
  const oversized = logoRoute(async () => new Response(new Uint8Array(512_001), { headers: { "Content-Type": "image/png" } }));
  assert.equal((await oversized("ticker=AAPL&exchange=NASDAQ")).headers.get("content-type"), "image/svg+xml");
  const outage = logoRoute(async () => { throw new Error("Timeout"); });
  assert.equal((await outage("ticker=AAPL&exchange=NASDAQ")).status, 200);
});
