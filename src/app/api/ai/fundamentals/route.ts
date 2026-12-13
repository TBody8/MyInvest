import { NextRequest, NextResponse } from "next/server";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";
import { loadFundamentals } from "@/lib/fundamentalsServer";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";
import { resolveMarketSymbol } from "@/lib/quotes";
import { loadMarketRisk } from "@/lib/marketRiskServer";
import { getRealMarketCandles } from "@/lib/marketHistory";
import { computeTechnicalSummary } from "@/lib/technicalIndicators";
import { buildAnalysisSnapshot, parseQuizSubmission, parseSavedThesis, thesisEvidence, type AnalysisSnapshotExtras } from "@/lib/fundamentalAnalysis";
import { generateFundamentalAnalysis } from "@/lib/fundamentalAnalystModel";
import { ANALYST_RETENTION_MS, createAnalystSession, getAnalystSession, removeAnalystSession, reserveAnalystCall, type AnalystSession } from "@/lib/fundamentalAnalysisSessions";
import { saveAnalystConversation, restoreAnalystConversation, deleteAnalystConversation } from "@/lib/fundamentalConversationRepository";
import type { AnalysisAction, AnalysisTurn, WebSearchMode } from "@/types/fundamentalAnalysis";
import type { AnalystConsensusData, FundamentalPeriodType } from "@/types/fundamentals";
import type { MarketBreadthData } from "@/app/api/macro/breadth/route";

const execAsync = promisify(execFile);

async function loadCompanyNewsForAi(symbol: string, companyName: string) {
  const key = `news-v2:${symbol}`;
  const cached = await readFundamentalsCache<{ items?: Array<{ title: string; url?: string; publishedAt?: string | null; publisher?: string | null }> }>(key).catch(() => null);
  if (cached && Date.now() - cached.timestamp < 30 * 60_000 && cached.data?.items) {
    return cached.data.items;
  }
  try {
    const fresh = await refreshFundamentalsCache<{ items?: Array<{ title: string; url?: string; publishedAt?: string | null; publisher?: string | null }> }>(key, async () => {
      const args = [path.join(process.cwd(), "src/lib/get_company_news.py"), symbol];
      if (companyName) args.push(companyName);
      const { stdout } = await execAsync("python", args, { timeout: 14000, maxBuffer: 2 * 1024 * 1024 });
      return JSON.parse(stdout.trim());
    });
    return fresh?.items || [];
  } catch {
    return cached?.data?.items || [];
  }
}

async function loadMacroContextForAi(): Promise<AnalysisSnapshotExtras["macro"]> {
  const [breadthCache, sentimentCache, calendarCache] = await Promise.all([
    readFundamentalsCache<MarketBreadthData>("macro-breadth-v1").catch(() => null),
    readFundamentalsCache<{ score?: number; rating?: string }>("macro-sentiment-v1").catch(() => null),
    readFundamentalsCache<{ events?: Array<{ name?: string; date?: string }> }>("macro-calendar-v1").catch(() => null),
  ]);
  const b = breadthCache?.data;
  const s = sentimentCache?.data;
  const cal = calendarCache?.data;
  if (!b && !s && !cal) return null;

  const hyg = b?.risk?.ratios?.find((r) => r.id === "hyg_ief");
  const rsp = b?.risk?.ratios?.find((r) => r.id === "rsp_spy");
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingEvents = (cal?.events || [])
    .filter((ev) => ev?.date && ev.date >= todayIso)
    .slice(0, 4)
    .map((ev) => `${ev.date}: ${ev.name || "Evento macro"}`);

  return {
    diagnosisLabel: b?.diagnosis?.label,
    diagnosisSummary: b?.diagnosis?.summary,
    pctAboveSma50: b?.breadth?.pctAboveSma50 ?? null,
    pctAboveSma200: b?.breadth?.pctAboveSma200 ?? null,
    mcclellan: b?.breadth?.mcclellan ?? null,
    riskOnCount: b?.risk?.riskOnCount,
    totalRatios: b?.risk?.totalRatios,
    hygIefStatus: hyg ? (hyg.status === "risk_on" ? "Ofensivo" : "Defensivo") : undefined,
    rspSpyStatus: rsp ? (rsp.status === "risk_on" ? "Ofensivo" : "Defensivo") : undefined,
    fearGreedScore: typeof s?.score === "number" ? s.score : null,
    fearGreedRating: s?.rating || null,
    upcomingEvents,
  };
}

export const dynamic = "force-dynamic";
export const maxDuration = 180;
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number, code: string) => NextResponse.json({ error, code }, { status, headers });

async function buildFreshSession(ticker: string, period: FundamentalPeriodType) {
  const symbol = await resolveMarketSymbol(ticker);
  const [core, valuation, estimates, risk, candles, cachedConsensus, cachedIndustry, macroContext] = await Promise.all([
    loadFundamentals(ticker, period, "core", { allowStale: true }),
    loadFundamentals(ticker, "annual", "valuation", { allowStale: true }).catch(() => null),
    period !== "ttm"
      ? loadFundamentals(ticker, period, "estimates", { allowStale: true }).catch(() => null)
      : Promise.resolve(null),
    loadMarketRisk(ticker).catch(() => null),
    getRealMarketCandles(ticker, "Y").catch(() => []),
    readFundamentalsCache<AnalystConsensusData>(`consensus-v1:${symbol}`).catch(() => null),
    readFundamentalsCache<NonNullable<AnalysisSnapshotExtras["industry"]>>(`industry-v3:${symbol}`).catch(() => null),
    loadMacroContextForAi().catch(() => null),
  ]);
  if (!core.data.history.length) return null;
  const companyNews = await loadCompanyNewsForAi(symbol, core.data.profile.name || "").catch(() => []);
  const technical = candles.length >= 2 ? computeTechnicalSummary(candles) : null;
  const extras: AnalysisSnapshotExtras = {
    forecasts: estimates?.data?.forecasts || core.data.forecasts || null,
    consensus: cachedConsensus?.data || null,
    industry: cachedIndustry?.data || null,
    news: companyNews,
    macro: macroContext,
  };
  const snapshot = buildAnalysisSnapshot(core.data, valuation?.data, risk, technical, extras);
  snapshot.coreVersion = core.data.contentVersion;
  snapshot.ticker = ticker;
  return createAnalystSession(snapshot);
}
function sameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true; // Non-browser clients still face the usage budget.
  try {
    const parsed = new URL(origin);
    // Next may expose its bind address (0.0.0.0) in nextUrl during local
    // development. The actual Host header is the browser's requested origin.
    const host = request.headers.get("host") || request.nextUrl.host;
    const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || request.nextUrl.protocol.replace(":", "");
    return parsed.host === host && parsed.protocol === `${protocol}:`;
  } catch { return false; }
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return fail("Origen no permitido", 403, "ORIGIN");
  if (!process.env.GEMINI_API_KEY) return fail("Configura GEMINI_API_KEY en el servidor para activar el análisis.", 503, "AI_NOT_CONFIGURED");
  let session: AnalystSession | null = null;
  let release: (() => void) | undefined;
  let newlyCreated = false;
  let locked = false;
  try {
    const raw = await request.text();
    if (raw.length > 24000) return fail("Petición demasiado grande", 413, "INPUT");
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object") return fail("Petición no válida", 400, "INPUT");
    const action = body.action as AnalysisAction;
    const ticker = typeof body.ticker === "string" ? body.ticker.trim().toUpperCase() : "";
    const period = body.period as FundamentalPeriodType;
    if (!["analyze", "chat", "review", "quiz", "grade_quiz", "debate", "committee"].includes(action) || !/^[A-Z0-9][A-Z0-9.^=_-]{0,39}$/.test(ticker)
      || !["annual", "quarterly", "ttm"].includes(period))
      return fail("Acción, ticker o período no válidos", 400, "INPUT");
    if (action === "analyze" && (body.thesis || body.question || body.sessionId))
      return fail("La primera lectura debe ser independiente y sin tesis.", 400, "INPUT");
    if (action === "chat" && (typeof body.question !== "string" || !body.question.trim() || body.question.length > 3000 || body.thesis))
      return fail("Pregunta no válida. La tesis requiere la acción de contraste explícita.", 400, "INPUT");
    if (["quiz", "grade_quiz", "debate", "committee"].includes(action) && body.thesis)
      return fail("La tesis requiere la acción de contraste explícita.", 400, "INPUT");
    const quizSubmission = action === "grade_quiz" ? parseQuizSubmission(body.quizSubmission) : undefined;
    const newThesis = action === "review" && body.thesisConsent === true ? parseSavedThesis(body.thesis) : undefined;
    if (action === "review" && !newThesis) return fail("Autoriza expresamente el envío de tu tesis para contrastarla.", 400, "CONSENT");
    if (action !== "analyze") {
      if (typeof body.sessionId === "string" && body.sessionId.length <= 50) {
        session = getAnalystSession(body.sessionId) || await restoreAnalystConversation(body.sessionId);
      }
      if (!session && action === "chat") {
        // Auto-recuperar sesión si expiró o se reinició el servidor para no bloquear el chat en solo lectura
        session = await buildFreshSession(ticker, period);
        if (!session) return fail("Sin cuentas publicadas suficientes para analizar este activo.", 422, "NO_ACCOUNTS");
        newlyCreated = true;
      }
      if (!session) return fail("Puedes consultar la conversación guardada, pero su sesión ya no está disponible. Inicia una nueva lectura solo si quieres volver a consultar a la IA.", 410, "SESSION_EXPIRED");
      if (session.snapshot.ticker !== ticker || session.snapshot.period !== period)
        return fail("La conversación pertenece a otra empresa o período.", 409, "SNAPSHOT_MISMATCH");
      if (session.busy) return fail("Ya hay una respuesta en curso.", 409, "BUSY");
      if (session.turns.length >= 20) return fail("Esta conversación alcanzó su límite. Inicia una nueva lectura.", 409, "TURN_LIMIT");
    }
    release = reserveAnalystCall();
    if (action === "analyze") {
      session = await buildFreshSession(ticker, period);
      if (!session) return fail("Sin cuentas publicadas suficientes para analizar este activo.", 422, "NO_ACCOUNTS");
      newlyCreated = true;
    }
    if (!session) throw new Error("AI_SESSION");
    session.busy = true; locked = true;
    const thesis = newThesis || session.thesis;
    const webSearchMode: WebSearchMode =
      body.webSearchMode === "on" || body.webSearchMode === "off" ? body.webSearchMode : "auto";
    const generated = await generateFundamentalAnalysis({
      snapshot: session.snapshot, action, question: action === "chat" ? body.question.trim() : undefined,
      thesis, quizSubmission, history: session.turns,
      webSearchMode,
    });
    const turn: AnalysisTurn = {
      action,
      ...(action === "chat" ? { question: body.question.trim() } : {}),
      ...(action === "grade_quiz" && quizSubmission ? { quizSubmission } : {}),
      answer: generated.answer,
      ...(generated.webSearchUsed ? { webSearchUsed: true } : {}),
      ...(generated.webSources && generated.webSources.length > 0 ? { webSources: generated.webSources } : {}),
      createdAt: new Date().toISOString(),
    };
    session.turns.push(turn); session.model = generated.model;
    if (newThesis) session.thesis = newThesis;
    session.expiresAt = Date.now() + ANALYST_RETENTION_MS;
    let persistenceNotice: string | undefined;
    try { await saveAnalystConversation(session); }
    catch {
      // A paid answer must still reach the browser if durable storage fails.
      persistenceNotice = "No se pudo guardar la sesión en el servidor. Conserva la copia de este navegador; continuar tras un reinicio podría requerir una nueva lectura.";
      console.warn("[Fundamentals AI] Conversation persistence unavailable");
    }
    return NextResponse.json({
      sessionId: session.id,
      snapshot: { ...session.snapshot, facts: [...session.snapshot.facts, ...(session.thesis ? thesisEvidence(session.thesis) : [])] },
      turn, model: generated.model, thesisIncluded: !!session.thesis,
      expiresAt: session.expiresAt, persistenceNotice,
    }, { headers });
  } catch (error) {
    if (newlyCreated && session) removeAnalystSession(session.id);
    const code = error instanceof Error ? error.message : "";
    if (error instanceof SyntaxError || code.includes("Tesis guardada") || code.includes("del test no válidas")) return fail("Petición o datos enviados no válidos.", 400, "INPUT");
    if (code === "AI_LOCAL_LIMIT" || code === "AI_PROVIDER_LIMIT") return fail("Límite temporal de consultas. Espera antes de volver a intentarlo.", 429, code);
    if (code === "AI_NOT_CONFIGURED") return fail("La configuración de IA del servidor no es válida.", 503, code);
    if (code === "AI_PROVIDER_BUSY") return fail("El proveedor de IA está temporalmente saturado. Tus datos no son el problema; vuelve a intentarlo más tarde.", 503, code);
    if (code === "AI_INCOMPLETE") return fail("El proveedor devolvió una respuesta incompleta. Reintenta la consulta.", 502, code);
    if (code === "AI_PROVIDER_ERROR") return fail("El proveedor rechazó la solicitud de análisis. Reintenta; si persiste, revisa la configuración del servidor.", 502, code);
    if (code === "AI_UNVERIFIED") return fail("La respuesta no superó la validación de formato y referencias. No se mostrará como análisis.", 502, code);
    return fail("No se pudo completar el análisis. Reintenta; no se ha sustituido por una respuesta inventada.", 502, "AI_UNAVAILABLE");
  } finally {
    if (locked && session) session.busy = false;
    release?.();
  }
}

export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request))
    return fail("Origen no permitido", 403, "ORIGIN");
  const id = request.nextUrl.searchParams.get("sessionId");
  if (id && id.length <= 50) {
    try { await deleteAnalystConversation(id); }
    catch { return fail("No se pudo borrar la copia del servidor. Reintenta el borrado.", 503, "DELETE_FAILED"); }
    removeAnalystSession(id);
  }
  return new NextResponse(null, { status: 204, headers });
}
