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
  vm.runInNewContext(code, { exports, require, process: { env: { GEMINI_API_KEY: "TEST-NOT-REAL" } },
    Date, Map, Set, Promise, console, Response, URL, Headers, AbortSignal, ...overrides });
  return exports;
}
const logic = load("src/lib/fundamentalAnalysis.ts");
const makeData = () => ({
  profile: { ticker: "TEST", symbol: "TEST", name: "Test", financialCurrency: "EUR", currency: "EUR" },
  periodType: "annual", history: [
    { date: "2024-12-31", period: "2024", isForecast: false, revenue: 100, netIncome: 10, operatingMargin: 30, operatingCashFlow: 30, capex: 10, freeCashFlow: 20 },
    { date: "2025-12-31", period: "2025", isForecast: false, revenue: 120, netIncome: 20, operatingMargin: 20, operatingCashFlow: 15, capex: 20, freeCashFlow: -5 },
  ], valuation: {}, historicalMultiples: [], forecasts: [], medians: {},
});
function answer(action = "analyze") {
  const s = () => ({ text: "Faltan datos para concluir.", kind: "limitation", evidenceIds: ["scope.methods"] });
  return { summary: s(), sections: logic.SECTION_KEYS[action].map(key => ({ key, items: [s()] })) };
}
test("snapshot computes ratios and interannual margin change without model arithmetic", () => {
  const snapshot = logic.buildAnalysisSnapshot(makeData());
  const get = id => snapshot.facts.find(f => f.id === id)?.value;
  assert.equal(get("accounts.2025-12-31.ocfToProfit"), 75);
  assert.equal(get("accounts.2025-12-31.fcfToProfit"), -25);
  assert.equal(get("accounts.2025-12-31.capexToRevenue"), 20 / 120 * 100);
  assert.ok(Math.abs(get("yoy.revenue") - 20) < 1e-8);
  assert.equal(get("yoy.operatingMargin"), -10);
  assert.equal(get("accounts.2025-12-31.totalDebt"), null);
});
test("zero beta survives and no source fills missing debt with zero", () => {
  const snapshot = logic.buildAnalysisSnapshot(makeData(), null, { beta: 0, volatility: 0, observations: 200, betaObservations: 200 });
  assert.equal(snapshot.facts.find(f => f.id === "market.beta").value, 0);
  assert.equal(snapshot.facts.find(f => f.id.endsWith(".totalDebt")).value, null);
});
test("sequential quarters are not mislabeled as year-on-year growth", () => {
  const data = makeData();
  data.periodType = "quarterly";
  data.history[0].date = "2025-09-30";
  assert.equal(logic.buildAnalysisSnapshot(data).facts.some(f => f.id.startsWith("yoy.")), false);
});
test("snapshot fingerprint changes with facts and excludes forecasts", () => {
  const data = makeData();
  const first = logic.buildAnalysisSnapshot(data);
  data.history.push({ ...data.history[1], isForecast: true, date: "2026-12-31", revenue: 999 });
  assert.equal(logic.buildAnalysisSnapshot(data).id, first.id);
  data.history[0].revenue = 200;
  assert.notEqual(logic.buildAnalysisSnapshot(data).id, first.id);
});
test("answer validation rejects invented references, digits and duplicate sections", () => {
  const facts = logic.buildAnalysisSnapshot(makeData()).facts;
  assert.ok(logic.validateAnalysisAnswer(answer(), facts, "analyze"));
  const invented = answer(); invented.summary.evidenceIds = ["invented.revenue"];
  assert.throws(() => logic.validateAnalysisAnswer(invented, facts, "analyze"), /referencias/);
  const digits = answer(); digits.summary.text = "Crecerá un 999%.";
  assert.throws(() => logic.validateAnalysisAnswer(digits, facts, "analyze"), /cifras/);
  const duplicate = answer(); duplicate.sections[1].key = duplicate.sections[0].key;
  assert.throws(() => logic.validateAnalysisAnswer(duplicate, facts, "analyze"), /Secciones/);
});
test("references require existence, not a fabricated assurance of semantic truth", () => {
  const data = makeData();
  const wrong = answer();
  wrong.summary.text = "El margen mejora."; // Deliberately false but structurally valid.
  wrong.summary.kind = "interpretation";
  wrong.summary.evidenceIds = ["yoy.operatingMargin"];
  assert.ok(logic.validateAnalysisAnswer(wrong, logic.buildAnalysisSnapshot(data).facts, "analyze"));
  // Explicitly documents why a human/model semantic evaluation is also needed.
});
test("observed live failures: lone trend endpoint and partial FCF explanation are rejected", () => {
  const facts = logic.buildAnalysisSnapshot(makeData()).facts;
  const lone = answer(); lone.summary.text = "El margen operativo mejora.";
  lone.summary.kind = "interpretation";
  lone.summary.evidenceIds = ["accounts.2025-12-31.operatingMargin"];
  assert.throws(() => logic.validateAnalysisAnswer(lone, facts, "analyze"), /comparación/);
  const partial = answer(); partial.summary.text = "El flujo libre de caja cae por el mayor CapEx.";
  partial.summary.kind = "interpretation";
  partial.summary.evidenceIds = ["yoy.freeCashFlow", "change.capex"];
  assert.throws(() => logic.validateAnalysisAnswer(partial, facts, "analyze"), /Atribución parcial/);
});
test("a CapEx/revenue comparison is not falsely rejected as a claim of revenue growth", () => {
  const facts = logic.buildAnalysisSnapshot(makeData()).facts;
  const result = answer();
  result.summary = { text: "La intensidad de capital, medida como CapEx sobre ingresos, ha aumentado al comparar los cierres anuales.",
    kind: "interpretation", evidenceIds: ["accounts.2024-12-31.capexToRevenue", "accounts.2025-12-31.capexToRevenue"] };
  assert.ok(logic.validateAnalysisAnswer(result, facts, "analyze"));
  result.summary.evidenceIds = ["accounts.2025-12-31.capexToRevenue"];
  assert.throws(() => logic.validateAnalysisAnswer(result, facts, "analyze"), /capexToRevenue/);
});
test("FCF/profit comparison requires its ratio history, not the growth of its denominator", () => {
  const facts = logic.buildAnalysisSnapshot(makeData()).facts;
  const result = answer();
  result.summary = { text: "El aumento del flujo operativo acompaña al flujo libre de caja estable en relación con el beneficio neto.",
    kind: "interpretation", evidenceIds: ["change.operatingCashFlow", "accounts.2024-12-31.fcfToProfit", "accounts.2025-12-31.fcfToProfit"] };
  assert.ok(logic.validateAnalysisAnswer(result, facts, "analyze"));
  result.summary.evidenceIds = ["change.operatingCashFlow", "accounts.2025-12-31.fcfToProfit"];
  assert.throws(() => logic.validateAnalysisAnswer(result, facts, "analyze"), /fcfToProfit/);
});
test("thesis review must address the author and link improvements to actual notes", () => {
  const facts = [...logic.buildAnalysisSnapshot(makeData()).facts, { id: "thesis.reason", label: "Tesis", value: "Hipótesis", origin: "personal", unit: "" }];
  const generic = answer("review");
  assert.throws(() => logic.validateAnalysisAnswer(generic, facts, "review"), /Revisión genérica/);
  const personal = answer("review");
  personal.summary = { text: "En tu tesis falta comprobar la conversión de caja.", kind: "limitation", evidenceIds: ["thesis.reason", "scope.methods"] };
  for (const section of personal.sections) for (const item of section.items) item.evidenceIds = ["thesis.reason", "scope.methods"];
  assert.ok(logic.validateAnalysisAnswer(personal, facts, "review"));
  personal.sections.find(s => s.key === "mejoras").items[0].evidenceIds = ["scope.methods"];
  assert.throws(() => logic.validateAnalysisAnswer(personal, facts, "review"), /Contraste/);
});
test("a user's incorrect premise quoted before a refutation is not treated as the analyst's trend claim", () => {
  const facts = [...logic.buildAnalysisSnapshot(makeData()).facts, { id: "thesis.reason", label: "Tesis", value: "La caja mejora", origin: "personal", unit: "" }];
  const result = { summary: { text: "En tu tesis, asumes que el flujo libre de caja mejora, pero el último flujo libre de caja es negativo.",
    kind: "interpretation", evidenceIds: ["thesis.reason", "accounts.2025-12-31.freeCashFlow"] },
    sections: logic.SECTION_KEYS.review.map(key => ({ key, items: [] })) };
  assert.ok(logic.validateAnalysisAnswer(result, facts, "review"));
  result.summary.text = "En tu tesis, asumes que el flujo libre de caja empeora, pero el flujo libre de caja mejora.";
  assert.throws(() => logic.validateAnalysisAnswer(result, facts, "review"), /Tendencia/);
});
test("thesis must be nonempty, dated and bounded; unknown private fields are stripped", () => {
  const thesis = { notes: { reason: "Mi hipótesis", advantage: "", watch: "", invalidate: "" }, updatedAt: "2026-11-18", secret: "must-not-send" };
  assert.equal(logic.parseSavedThesis(thesis).secret, undefined);
  assert.throws(() => logic.parseSavedThesis({ ...thesis, notes: { ...thesis.notes, reason: "" } }));
  assert.throws(() => logic.parseSavedThesis({ ...thesis, updatedAt: "invalid" }));
  assert.throws(() => logic.parseSavedThesis({ ...thesis, notes: { ...thesis.notes, reason: "a".repeat(4001) } }));
});

function model(fetch) {
  return load("src/lib/fundamentalAnalystModel.ts", { fetch, require: id => id === "./fundamentalAnalysis" ? logic : require(id) });
}
const providerResponse = a => new Response(JSON.stringify({
  modelVersion: "test-model", candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(a) }] } }],
}));
test("model request is independent, server-key-only and repair is bounded", async () => {
  const calls = [];
  const bad = answer(); bad.summary.evidenceIds = ["invented"];
  const generate = model(async (url, init) => {
    calls.push({ url, init });
    return providerResponse(calls.length === 1 ? bad : answer());
  }).generateFundamentalAnalysis;
  const result = await generate({ snapshot: logic.buildAnalysisSnapshot(makeData()), action: "analyze" });
  assert.equal(calls.length, 2);
  assert.equal(result.attempts, 2);
  assert.ok(!calls[0].url.includes("TEST-NOT-REAL"));
  const body = JSON.parse(calls[0].init.body);
  const content = JSON.parse(body.contents[0].parts[0].text);
  assert.equal(content.personalThesis, null);
  assert.equal(content.draftToRepair, null);
  const repairContent = JSON.parse(JSON.parse(calls[1].init.body).contents[0].parts[0].text);
  assert.equal(JSON.parse(repairContent.draftToRepair).summary.evidenceIds[0], "invented");
  assert.ok(repairContent.validationFeedback.includes("Corrige el borrador"));
  assert.equal(content.snapshot.facts.some(f => f.id.startsWith("thesis.")), false);
});
test("unverifiable output and quota errors never produce fallback invented answers", async () => {
  let calls = 0;
  const invalid = model(async () => { calls++; return providerResponse({}); }).generateFundamentalAnalysis;
  await assert.rejects(invalid({ snapshot: logic.buildAnalysisSnapshot(makeData()), action: "analyze" }), /AI_UNVERIFIED/);
  assert.equal(calls, 2);
  const limited = model(async () => new Response("", { status: 429 })).generateFundamentalAnalysis;
  await assert.rejects(limited({ snapshot: logic.buildAnalysisSnapshot(makeData()), action: "analyze" }), /AI_PROVIDER_LIMIT/);
});

function routeHarness() {
  const sessions = load("src/lib/fundamentalAnalysisSessions.ts");
  let modelCalls = 0;
  const route = load("src/app/api/ai/fundamentals/route.ts", { require: id => ({
    "next/server": { NextResponse: Response },
    "@/lib/fundamentalsServer": { loadFundamentals: async () => ({ data: makeData() }) },
    "@/lib/marketRiskServer": { loadMarketRisk: async () => { throw new Error("Unavailable"); } },
    "@/lib/marketHistory": { getRealMarketCandles: async () => [] },
    "@/lib/technicalIndicators": { computeTechnicalSummary: () => null },
    "@/lib/fundamentalAnalysis": logic,
    "@/lib/fundamentalAnalysisSessions": sessions,
    "@/lib/fundamentalConversationRepository": {
      saveAnalystConversation: async () => {},
      restoreAnalystConversation: async () => null,
      deleteAnalystConversation: async () => {},
    },
    "@/lib/fundamentalAnalystModel": { generateFundamentalAnalysis: async input => {
      modelCalls++;
      return { answer: answer(input.action), model: "test" };
    } },
  })[id] || require(id) });
  const req = (body, headers = {}) => ({ nextUrl: new URL("http://localhost/api/ai/fundamentals"), headers: new Headers(headers), text: async () => JSON.stringify(body) });
  return { route, req, sessions, calls: () => modelCalls };
}
test("API loads financial values itself and refuses thesis in independent analysis", async () => {
  const { route, req, calls } = routeHarness();
  const bad = await route.POST(req({ ticker: "TEST", period: "annual", action: "analyze", thesis: { reason: "agree" } }));
  assert.equal(bad.status, 400);
  assert.equal(calls(), 0);
  const good = await route.POST(req({ ticker: "TEST", period: "annual", action: "analyze", history: [{ revenue: 999999 }] }));
  assert.equal(good.status, 200);
  const data = await good.json();
  assert.equal(data.thesisIncluded, false);
  assert.equal(data.snapshot.facts.find(f => f.id === "accounts.2025-12-31.revenue").value, 120);
});
test("API enforces explicit thesis consent and company isolation", async () => {
  const { route, req } = routeHarness();
  const created = await (await route.POST(req({ ticker: "TEST", period: "annual", action: "analyze" }))).json();
  const base = { ticker: "TEST", period: "annual", sessionId: created.sessionId };
  assert.equal((await route.POST(req({ ...base, action: "review" }))).status, 400);
  assert.equal((await route.POST(req({ ...base, ticker: "OTHER", action: "chat", question: "Hola" }))).status, 409);
  assert.equal((await route.POST(req({ ...base, action: "chat", question: "Hola", thesis: {} }))).status, 400);
  const thesis = { notes: { reason: "Mi tesis", advantage: "", watch: "", invalidate: "" }, updatedAt: "2026-11-18" };
  const review = await route.POST(req({ ...base, action: "review", thesisConsent: true, thesis }));
  assert.equal(review.status, 200);
  assert.equal((await review.json()).thesisIncluded, true);
});
test("API rejects cross-origin, oversized and expired sessions without model calls", async () => {
  const { route, req, calls } = routeHarness();
  const base = { ticker: "TEST", period: "annual", action: "analyze" };
  assert.equal((await route.POST(req(base, { origin: "https://evil.example" }))).status, 403);
  assert.equal((await route.POST(req({ ...base, extra: "x".repeat(25000) }))).status, 413);
  assert.equal((await route.POST(req({ ...base, action: "chat", question: "Hola", sessionId: "unknown" }))).status, 410);
  assert.equal(calls(), 0);
});
test("same-origin browser requests work when Next exposes its bind address", async () => {
  const { route, req } = routeHarness();
  const request = req({ ticker: "TEST", period: "annual", action: "analyze" }, {
    origin: "http://localhost:3000", host: "localhost:3000", "x-forwarded-proto": "http",
  });
  request.nextUrl = new URL("http://0.0.0.0:3000/api/ai/fundamentals");
  assert.equal((await route.POST(request)).status, 200);
});
test("busy sessions stay locked when a concurrent request is refused", async () => {
  const { route, req, sessions } = routeHarness();
  const session = sessions.createAnalystSession(logic.buildAnalysisSnapshot(makeData()));
  const response = await route.POST(req({ ticker: "TEST", period: "annual", action: "chat", question: "Hola", sessionId: session.id }));
  assert.equal(response.status, 409);
  assert.equal(session.busy, true);
});
test("local provider budget limits simultaneous and hourly usage", () => {
  const { reserveAnalystCall } = load("src/lib/fundamentalAnalysisSessions.ts");
  const releases = Array.from({ length: 3 }, () => reserveAnalystCall());
  assert.throws(() => reserveAnalystCall(), /AI_LOCAL_LIMIT/);
  releases.forEach(release => { release(); release(); });
  for (let i = 0; i < 57; i++) reserveAnalystCall()();
  assert.throws(() => reserveAnalystCall(), /AI_LOCAL_LIMIT/);
});
test("snapshot exposes marketCap, FCF yield and target range when present", () => {
  const data = makeData();
  data.profile.marketCap = 1000;
  data.profile.enterpriseValue = 950;
  data.valuation.targetLowPrice = 80;
  data.valuation.targetHighPrice = 140;
  data.valuation.pegRatio = 1.5;
  const snap = logic.buildAnalysisSnapshot(data);
  assert.equal(snap.facts.find(f => f.id === "valuation.marketCap").value, 1000);
  assert.equal(snap.facts.find(f => f.id === "valuation.enterpriseValue").value, 950);
  assert.equal(snap.facts.find(f => f.id === "valuation.targetLow").value, 80);
  assert.equal(snap.facts.find(f => f.id === "valuation.targetHigh").value, 140);
  assert.equal(snap.facts.find(f => f.id === "valuation.pegRatio").value, 1.5);
  assert.equal(snap.facts.find(f => f.id === "valuation.fcfYield").value, -0.5);
});
test("quiz and grade_quiz validate structure, references and submissions", () => {
  const snap = logic.buildAnalysisSnapshot(makeData());
  const quizAnswer = {
    summary: { text: "Vamos a comprobar si has captado la calidad del crecimiento y la caja.", kind: "interpretation", evidenceIds: ["scope.coverage"] },
    sections: [
      {
        key: "preguntas",
        items: [
          { text: "¿El crecimiento de ingresos se tradujo en expansión de margen operativo?", kind: "hypothesis", evidenceIds: ["yoy.revenue", "yoy.operatingMargin"] },
          { text: "¿Qué explica el cambio en el flujo libre de caja respecto al ejercicio anterior?", kind: "hypothesis", evidenceIds: ["change.operatingCashFlow", "change.capex", "change.freeCashFlow"] },
          { text: "¿El múltiplo actual cuenta con histórico suficiente para compararse?", kind: "hypothesis", evidenceIds: ["valuation.trailingPE", "valuation.historyCoverage"] },
        ],
      },
      { key: "limites", items: [{ text: "Solo se evalúan los datos incluidos en esta instantánea.", kind: "limitation", evidenceIds: ["scope.methods"] }] },
    ],
  };
  const validQuiz = logic.validateAnalysisAnswer(quizAnswer, snap.facts, "quiz");
  assert.equal(validQuiz.sections.find(s => s.key === "preguntas").items.length, 3);
  assert.throws(() => logic.validateAnalysisAnswer({ ...quizAnswer, sections: [{ key: "preguntas", items: [] }, quizAnswer.sections[1]] }, snap.facts, "quiz"), /al menos una pregunta/);

  const parsedSub = logic.parseQuizSubmission({ questions: ["P1", "P2", "P3"], answers: ["R1", "", "R3"] });
  assert.deepEqual(parsedSub.answers, ["R1", "", "R3"]);
  assert.throws(() => logic.parseQuizSubmission({ questions: ["P1"], answers: ["R1", "R2"] }), /no válidas/);

  const gradeAnswer = {
    summary: { text: "Has entendido bien la tendencia de ventas, aunque conviene matizar la caja libre.", kind: "interpretation", evidenceIds: ["yoy.revenue", "yoy.freeCashFlow"] },
    sections: [
      { key: "aciertos", items: [{ text: "Identificaste correctamente la evolución positiva de los ingresos.", kind: "interpretation", evidenceIds: ["yoy.revenue"] }] },
      { key: "correcciones", items: [{ text: "En la segunda pregunta faltó considerar el aumento de CapEx junto al flujo operativo.", kind: "interpretation", evidenceIds: ["change.operatingCashFlow", "change.capex"] }] },
      { key: "limites", items: [{ text: "La corrección se limita al alcance publicado.", kind: "limitation", evidenceIds: ["scope.methods"] }] },
    ],
  };
  const validGrade = logic.validateAnalysisAnswer(gradeAnswer, snap.facts, "grade_quiz");
  assert.equal(validGrade.sections.find(s => s.key === "correcciones").items.length, 1);
});
test("debate (Bull vs Bear) and committee (3 styles) validate with technical facts", async () => {
  const technical = {
    currentPrice: 150, sma50: 160, sma200: 140,
    distanceToSma50Pct: -6.25, distanceToSma200Pct: 7.14,
    rsi14: 38.5, high52w: 200, low52w: 110,
    drawdownFrom52wHighPct: -25.0, positionIn52wRangePct: 44.4,
    return1mPct: -8.0, return6mPct: 12.0, return1yPct: 24.5, sessionsCount: 252,
  };
  const snap = logic.buildAnalysisSnapshot(makeData(), null, null, technical);
  assert.equal(snap.facts.find(f => f.id === "technical.rsi14").value, 38.5);
  assert.equal(snap.facts.find(f => f.id === "technical.distanceToSma200Pct").value, 7.14);

  const debateAnswer = {
    summary: { text: "El debate contrapone la expansión de ventas frente al deterioro de la caja libre.", kind: "interpretation", evidenceIds: ["yoy.revenue", "yoy.freeCashFlow"] },
    sections: [
      { key: "alcista", items: [{ text: "Los ingresos avanzan interanualmente y el precio se mantiene sobre la media larga.", kind: "interpretation", evidenceIds: ["yoy.revenue", "technical.distanceToSma200Pct"] }] },
      { key: "bajista", items: [{ text: "El flujo libre de caja se deteriora con caída del flujo operativo y mayor desembolso en CapEx.", kind: "interpretation", evidenceIds: ["change.freeCashFlow", "change.operatingCashFlow", "change.capex"] }] },
      { key: "veredicto", items: [{ text: "Conviene vigilar si el flujo operativo vuelve a crecer junto con el pulso técnico.", kind: "hypothesis", evidenceIds: ["change.operatingCashFlow", "technical.rsi14"] }] },
      { key: "limites", items: [{ text: "No hay desglose por segmentos ni coste de capital calculado.", kind: "limitation", evidenceIds: ["scope.methods"] }] },
    ],
  };
  const validDebate = logic.validateAnalysisAnswer(debateAnswer, snap.facts, "debate");
  assert.equal(validDebate.sections.length, 4);

  const committeeAnswer = {
    summary: { text: "El comité valora el crecimiento comercial pero exige prudencia por la conversión de caja.", kind: "interpretation", evidenceIds: ["yoy.revenue", "accounts.2025-12-31.fcfToProfit"] },
    sections: [
      { key: "calidad", items: [{ text: "El retorno sobre el capital invertido y los márgenes requieren confirmar estabilidad en caja.", kind: "interpretation", evidenceIds: ["accounts.2025-12-31.roic", "accounts.2025-12-31.operatingMargin"] }] },
      { key: "crecimiento", items: [{ text: "La expansión de ingresos convive con una mayor inversión en capital.", kind: "interpretation", evidenceIds: ["yoy.revenue", "accounts.2025-12-31.capexToRevenue"] }] },
      { key: "margen_seguridad", items: [{ text: "La caída desde máximos y la deuda exigen cautela sobre el margen de seguridad.", kind: "interpretation", evidenceIds: ["technical.drawdownFrom52wHighPct", "accounts.2025-12-31.netDebt"] }] },
      { key: "limites", items: [{ text: "Falta histórico amplio de múltiplos comparables.", kind: "limitation", evidenceIds: ["valuation.historyCoverage"] }] },
    ],
  };
  const validCommittee = logic.validateAnalysisAnswer(committeeAnswer, snap.facts, "committee");
  assert.equal(validCommittee.sections.length, 4);

  const { route, req } = routeHarness();
  const created = await (await route.POST(req({ ticker: "TEST", period: "annual", action: "analyze" }))).json();
  assert.equal((await route.POST(req({ ticker: "TEST", period: "annual", sessionId: created.sessionId, action: "debate" }))).status, 200);
  assert.equal((await route.POST(req({ ticker: "TEST", period: "annual", sessionId: created.sessionId, action: "committee" }))).status, 200);
  assert.equal((await route.POST(req({ ticker: "TEST", period: "annual", sessionId: created.sessionId, action: "debate", thesis: {} }))).status, 400);
});
