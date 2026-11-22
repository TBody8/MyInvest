const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs"), vm = require("node:vm"), ts = require("typescript");
function load(file, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, { exports, require, Date, Map, Set, Promise, console, ...globals });
  return exports;
}
function storage() {
  const target = {};
  Object.defineProperties(target, {
    getItem: { value: key => target[key] || null },
    setItem: { value: (key, value) => { target[key] = value; } },
    removeItem: { value: key => { delete target[key]; } },
  });
  return target;
}
const snapshot = ticker => ({ ticker, symbol: ticker, period: "annual", id: ticker, facts: [{ id: "scope.methods", origin: "coverage", value: "method" }] });
const response = (ticker, action = "analyze", personalText) => ({
  sessionId: `${ticker}-saved-session`, snapshot: { ...snapshot(ticker), facts: [...snapshot(ticker).facts,
    ...(personalText ? [{ id: "thesis.reason", origin: "personal", value: personalText }] : [])] },
  turn: { action, createdAt: new Date().toISOString(), answer: { summary: { text: "Tu argumento necesita comprobarse.", kind: "limitation", evidenceIds: ["scope.methods"] }, sections: [] } },
  model: "test", thesisIncluded: action === "review", expiresAt: Date.now() + 86400000,
});
function client(localStorage = storage(), fetch = async () => { throw Error("Unexpected call"); }) {
  return load("src/lib/fundamentalConversationClient.ts", { window: {}, localStorage, fetch });
}
test("navigation and reload restore conversation and draft without a model request", async () => {
  const disk = storage();
  let calls = 0;
  const fetch = async (_url, init) => { calls++; return { ok: true, json: async () => response(JSON.parse(init.body).ticker) }; };
  const store = client(disk, fetch);
  await store.sendConversation("AAPL", "annual", "analyze");
  store.setConversationQuestion("AAPL:annual", "Borrador sin enviar");
  store.hydrateConversation("MSFT", "annual");
  const restored = store.hydrateConversation("AAPL", "annual");
  assert.equal(restored.responses.length, 1);
  assert.equal(restored.question, "Borrador sin enviar");
  await store.sendConversation("AAPL", "annual", "analyze");
  assert.equal(calls, 1, "reopening must not re-analyze");
  const freshPage = client(disk, fetch);
  assert.equal(freshPage.hydrateConversation("AAPL", "annual").responses.length, 1);
  assert.equal(freshPage.getConversation("AAPL:annual").question, "Borrador sin enviar");
  assert.equal(freshPage.hydrateConversation("AAPL", "quarterly").responses.length, 0);
  assert.equal(calls, 1);
});
test("in-flight generation belongs to the conversation and is not duplicated or lost on navigation", async () => {
  let resolve, calls = 0;
  const store = client(storage(), () => { calls++; return new Promise(r => { resolve = r; }); });
  const original = store.sendConversation("AAPL", "annual", "analyze");
  assert.equal(store.getConversation("AAPL:annual").busy, true);
  const unsubscribe = store.subscribeConversation("AAPL:annual", () => {});
  unsubscribe();
  store.hydrateConversation("MSFT", "annual");
  await store.sendConversation("AAPL", "annual", "analyze");
  assert.equal(calls, 1);
  resolve({ ok: true, json: async () => response("AAPL") });
  await original;
  assert.equal(store.getConversation("AAPL:annual").responses.length, 1);
  assert.equal(store.getConversation("AAPL:annual").busy, false);
});
test("each saved thesis review retains the evidence of the actual notes reviewed", async () => {
  const disk = storage(); let index = 0;
  const store = client(disk, async () => ({ ok: true, json: async () => {
    index++; return response("AAPL", index === 1 ? "analyze" : "review", index === 2 ? "Primera tesis" : index === 3 ? "Tesis revisada" : undefined);
  } }));
  await store.sendConversation("AAPL", "annual", "analyze");
  await store.sendConversation("AAPL", "annual", "review", {});
  await store.sendConversation("AAPL", "annual", "review", {});
  const restored = client(disk).hydrateConversation("AAPL", "annual").responses;
  assert.equal(restored[0].snapshot.facts.some(f => f.id === "thesis.reason"), false);
  assert.equal(restored[1].snapshot.facts.find(f => f.id === "thesis.reason").value, "Primera tesis");
  assert.equal(restored[2].snapshot.facts.find(f => f.id === "thesis.reason").value, "Tesis revisada");
});
test("expired server session leaves transcript readable and never automatically recalculates", async () => {
  const disk = storage();
  let calls = 0;
  const store = client(disk, async (_url, init) => {
    calls++;
    if (JSON.parse(init.body).action === "analyze") return { ok: true, json: async () => response("AAPL") };
    return { ok: false, json: async () => ({ code: "SESSION_EXPIRED", error: "Sesión caducada" }) };
  });
  await store.sendConversation("AAPL", "annual", "analyze");
  store.setConversationQuestion("AAPL:annual", "Pregunta");
  await store.sendConversation("AAPL", "annual", "chat");
  assert.equal(store.getConversation("AAPL:annual").readOnly, true);
  assert.equal(store.getConversation("AAPL:annual").responses.length, 1);
  await store.sendConversation("AAPL", "annual", "analyze");
  await store.sendConversation("AAPL", "annual", "chat");
  assert.equal(calls, 2);
});
test("explicit delete removes only this conversation, not thesis or other companies", async () => {
  const disk = storage(); const methods = [];
  disk.setItem("investment-thesis-v1:AAPL", "private note");
  const store = client(disk, async (_url, init) => {
    methods.push(init.method);
    return { ok: true, json: async () => response(JSON.parse(init.body).ticker) };
  });
  await store.sendConversation("AAPL", "annual", "analyze");
  await store.sendConversation("MSFT", "annual", "analyze");
  assert.equal(await store.deleteConversation("AAPL", "annual"), true);
  assert.equal(methods.filter(m => m === "DELETE").length, 1);
  assert.equal(disk.getItem("fundamental-conversation-v1:AAPL:annual"), null);
  assert.equal(disk.getItem("investment-thesis-v1:AAPL"), "private note");
  assert.ok(disk.getItem("fundamental-conversation-v1:MSFT:annual"));
});
test("blocked browser storage does not lose in-memory answers and shows a notice", async () => {
  const store = client({ getItem: () => null, setItem: () => { throw Error("blocked"); } },
    async () => ({ ok: true, json: async () => response("AAPL") }));
  await store.sendConversation("AAPL", "annual", "analyze");
  assert.equal(store.getConversation("AAPL:annual").responses.length, 1);
  assert.ok(store.getConversation("AAPL:annual").notice.includes("no permite guardar"));
});
test("durable server sessions restore after memory loss and keep the same lock", async () => {
  const rows = new Map();
  const db = { appSetting: {
    upsert: async q => rows.set(q.where.key, { value: q.update.value }),
    findUnique: async q => rows.get(q.where.key) || null,
    deleteMany: async q => { if (typeof q.where.key === "string") rows.delete(q.where.key); },
  } };
  const sessions = load("src/lib/fundamentalAnalysisSessions.ts");
  const repository = load("src/lib/fundamentalConversationRepository.ts", {
    require: id => id === "./db" ? db : id === "./fundamentalAnalysisSessions" ? sessions : require(id),
  });
  const session = sessions.createAnalystSession(snapshot("AAPL"));
  session.turns.push(response("AAPL").turn);
  session.busy = false;
  await repository.saveAnalystConversation(session);
  sessions.removeAnalystSession(session.id);
  const [a, b] = await Promise.all([repository.restoreAnalystConversation(session.id), repository.restoreAnalystConversation(session.id)]);
  assert.equal(a, b);
  assert.equal(a.turns.length, 1);
  assert.equal(a.snapshot.ticker, "AAPL");
  assert.equal(a.busy, false);
  await repository.deleteAnalystConversation(session.id);
  sessions.removeAnalystSession(session.id);
  assert.equal(await repository.restoreAnalystConversation(session.id), null);
});
