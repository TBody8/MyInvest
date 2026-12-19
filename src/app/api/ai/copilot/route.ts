import { NextRequest, NextResponse } from "next/server";
import https from "https";
import prisma from "@/lib/db";
import { readFundamentalsCache } from "@/lib/fundamentalsCache";
import type { MarketBreadthData } from "@/app/api/macro/breadth/route";
import type { OpportunityScreenerData } from "@/lib/opportunityScreener";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

type WebSearchMode = "auto" | "on" | "off";

interface WebSource {
  title: string;
  url: string;
  domain: string;
}

interface ChatHistoryTurn {
  role: "user" | "assistant";
  text: string;
}

interface ClientPortfolioSnapshot {
  broker?: string;
  isDemoData?: boolean;
  lastUpdated?: string;
  summary?: {
    totalValue?: number;
    totalInvested?: number;
    realProfit?: number;
    realProfitPct?: number;
    unrealizedProfit?: number;
    realizedProfit?: number;
    totalDividends?: number;
    freeCash?: number;
    dailyChange?: number;
    dailyChangePct?: number;
    twrPct?: number;
    vsSp500Pct?: number;
    maxDrawdownPct?: number;
    diversificationLabel?: string;
    maxConcentrationTicker?: string;
    maxConcentrationPct?: number;
  };
  positions?: Array<{
    ticker: string;
    name?: string;
    quantity?: number;
    averagePrice?: number;
    currentPrice?: number;
    currentValue?: number;
    ppl?: number;
    pplPct?: number;
    weight?: number;
    broker?: string;
  }>;
}

const EXTERNAL_SEARCH_INTENT_RE =
  /notici|actualid|hoy|ayer|esta semana|este mes|recient|ultim|arancel|tariff|trump|fed\b|bce|tipos de interes|inflacion|guerra|geopolit|china|europa|regulac|competid|earnings|resultados|mercado hoy|bolsa hoy|sp\s*500|s&p|nasdaq|bitcoin|btc|oro|petroleo|macro|economia|invertir en|que opinas de|busca|google/i;

function sameOrigin(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const host = request.headers.get("host") || request.nextUrl.host;
    const protocol =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      request.nextUrl.protocol.replace(":", "");
    return parsed.host === host && parsed.protocol === `${protocol}:`;
  } catch {
    return false;
  }
}

function shouldEnableWebSearch(
  question: string,
  mode: WebSearchMode,
  ownedTickers: Set<string>
): boolean {
  if (mode === "off") return false;
  if (mode === "on") return true;
  const normalized = question.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (EXTERNAL_SEARCH_INTENT_RE.test(normalized)) return true;
  // Si el usuario menciona un ticker en mayúsculas que NO está en su cartera, activar búsqueda web
  const tickerMatches = question.match(/\b[A-Z]{2,5}\b/g) || [];
  const ignore = new Set(["EUR", "USD", "ETF", "ETFS", "PER", "RSI", "ATR", "ADX", "SMA", "FCF", "ROE", "ROIC", "VIX", "FED", "BCE", "PIB", "IPC", "IA", "AI", "DCA"]);
  for (const sym of tickerMatches) {
    if (!ignore.has(sym) && !ownedTickers.has(sym)) {
      return true;
    }
  }
  return false;
}

function httpsPostJson(
  hostname: string,
  reqPath: string,
  payload: unknown,
  extraHeaders: Record<string, string> = {},
  timeoutMs = 45000
): Promise<{ status: number; body: string }> {
  const raw = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        path: reqPath,
        method: "POST",
        family: 4,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(raw),
          ...extraHeaders,
        },
        timeout: timeoutMs,
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          resolve({ status: res.statusCode || 0, body: data });
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error(`HTTPS timeout (${hostname})`)));
    req.on("error", (err) => reject(err));
    req.write(raw);
    req.end();
  });
}

function extractWebSources(candidate: Record<string, unknown> | undefined): WebSource[] {
  const meta = candidate?.groundingMetadata as
    | { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> }
    | undefined;
  const chunks = meta?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: WebSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri?.trim();
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let domain = "web";
    try {
      domain = new URL(uri).hostname.replace(/^www\./, "");
    } catch {
      domain = "web";
    }
    sources.push({
      title: (chunk?.web?.title || domain).trim().slice(0, 90),
      url: uri,
      domain,
    });
    if (sources.length >= 6) break;
  }
  return sources;
}

function round2(n: number | null | undefined): number | null {
  return typeof n === "number" && Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}

async function buildUnifiedContext(clientPortfolio?: ClientPortfolioSnapshot | null) {
  const [snapshots, dividends, breadthCache, sentimentCache, screenerCache] = await Promise.all([
    prisma.accountSnapshot
      .findMany({ orderBy: { date: "asc" }, take: 400 })
      .catch(() => []),
    prisma.dividendRecord
      .findMany({ orderBy: { paidOn: "desc" }, take: 15 })
      .catch(() => []),
    readFundamentalsCache<MarketBreadthData>("macro-breadth-v1").catch(() => null),
    readFundamentalsCache<{ score?: number; rating?: string }>("macro-sentiment-v1").catch(() => null),
    readFundamentalsCache<OpportunityScreenerData>("macro-screener-v3").catch(() => null),
  ]);

  // 1. Evolución histórica de snapshots
  let evolucionHistorica: Record<string, unknown> | null = null;
  if (snapshots.length > 0) {
    const latest = snapshots[snapshots.length - 1];
    const first = snapshots[0];
    const nowMs = latest.date.getTime();
    const findAtDaysAgo = (days: number) => {
      const target = nowMs - days * 86_400_000;
      if (first.date.getTime() > target + 5 * 86_400_000) return null;
      let match = snapshots[0];
      for (const s of snapshots) {
        if (s.date.getTime() <= target) match = s;
        else break;
      }
      return match;
    };

    const deltaFrom = (ref: typeof latest | null) => {
      if (!ref) return null;
      return {
        desdeFecha: ref.date.toISOString().slice(0, 10),
        valorAntesEur: round2(ref.totalValue),
        valorAhoraEur: round2(latest.totalValue),
        cambioBeneficioRealEur: round2(latest.realProfit - ref.realProfit),
        beneficioRealAntesPct: round2(ref.realProfitPct),
        beneficioRealAhoraPct: round2(latest.realProfitPct),
        aportacionNetaEur: round2(latest.totalInvested - ref.totalInvested),
      };
    };

    const peakValue = Math.max(...snapshots.map((s) => s.totalValue));
    const drawdownPct = peakValue > 0 ? round2(((latest.totalValue - peakValue) / peakValue) * 100) : null;

    evolucionHistorica = {
      primerRegistro: first.date.toISOString().slice(0, 10),
      ultimoRegistro: latest.date.toISOString().slice(0, 10),
      numDiasRegistrados: snapshots.length,
      patrimonioMaximoHistoricoEur: round2(peakValue),
      caidaDesdeMaximoPct: drawdownPct,
      ultimos7Dias: deltaFrom(findAtDaysAgo(7)),
      ultimos30Dias: deltaFrom(findAtDaysAgo(30)),
      ultimos90Dias: deltaFrom(findAtDaysAgo(90)),
      ultimoAno: deltaFrom(findAtDaysAgo(365)),
      desdeInicio: {
        beneficioRealEur: round2(latest.realProfit),
        beneficioRealPct: round2(latest.realProfitPct),
        beneficioRealizadoEur: round2(latest.realizedProfit),
        beneficioLatenteEur: round2(latest.unrealizedProfit),
        dividendosAcumuladosEur: round2(latest.totalDividends),
      },
    };
  }

  // 2. Cartera actual (prioriza la vista viva del cliente, con fallback al último snapshot)
  const positions = (clientPortfolio?.positions || [])
    .slice(0, 40)
    .map((p) => ({
      ticker: p.ticker,
      nombre: p.name || p.ticker,
      pesoPct: round2(p.weight),
      valorActualEur: round2(p.currentValue),
      pplEur: round2(p.ppl),
      pplPct: round2(p.pplPct),
      cantidad: round2(p.quantity),
      precioMedio: round2(p.averagePrice),
      precioActual: round2(p.currentPrice),
      broker: p.broker || clientPortfolio?.broker || "all",
    }))
    .sort((a, b) => (b.pesoPct ?? 0) - (a.pesoPct ?? 0));

  const carteraActual = clientPortfolio?.summary
    ? {
        vistaActiva: clientPortfolio.broker || "all",
        esDatosDemo: Boolean(clientPortfolio.isDemoData),
        ultimaActualizacion: clientPortfolio.lastUpdated || null,
        resumenEur: {
          valorTotal: round2(clientPortfolio.summary.totalValue),
          totalInvertido: round2(clientPortfolio.summary.totalInvested),
          efectivoLibre: round2(clientPortfolio.summary.freeCash),
          beneficioRealTotal: round2(clientPortfolio.summary.realProfit),
          beneficioRealPct: round2(clientPortfolio.summary.realProfitPct),
          beneficioLatente: round2(clientPortfolio.summary.unrealizedProfit),
          beneficioRealizado: round2(clientPortfolio.summary.realizedProfit),
          dividendosTotales: round2(clientPortfolio.summary.totalDividends),
          cambioDiarioEur: round2(clientPortfolio.summary.dailyChange),
          cambioDiarioPct: round2(clientPortfolio.summary.dailyChangePct),
          twrPct: round2(clientPortfolio.summary.twrPct),
          diferencialVsSp500Pct: round2(clientPortfolio.summary.vsSp500Pct),
          maxDrawdownPct: round2(clientPortfolio.summary.maxDrawdownPct),
          diversificacion: clientPortfolio.summary.diversificationLabel || null,
          mayorConcentracion: clientPortfolio.summary.maxConcentrationTicker
            ? `${clientPortfolio.summary.maxConcentrationTicker} (${round2(clientPortfolio.summary.maxConcentrationPct)}%)`
            : null,
        },
        numPosiciones: positions.length,
        posiciones: positions,
      }
    : null;

  // 3. Macro y Salud del Mercado
  const b = breadthCache?.data;
  const s = sentimentCache?.data;
  const macroYSaludMercado =
    b || s
      ? {
          diagnostico: b?.diagnosis?.label || null,
          resumen: b?.diagnosis?.summary || null,
          pctSobreSma50: b?.breadth?.pctAboveSma50 ?? null,
          pctSobreSma200: b?.breadth?.pctAboveSma200 ?? null,
          osciladorMcClellan: b?.breadth?.mcclellan ?? null,
          ratiosRiesgo: b?.risk
            ? {
                ofensivos: `${b.risk.riskOnCount}/${b.risk.totalRatios}`,
                detalle: b.risk.ratios.map((r) => ({
                  ratio: r.label,
                  estado: r.status === "risk_on" ? "Ofensivo" : "Defensivo",
                  cambio20dPct: r.change20dPct,
                })),
              }
            : null,
          fearAndGreed: s ? { puntuacion: s.score ?? null, estado: s.rating || null } : null,
        }
      : null;

  // 4. Radar de Entradas Quant v2
  const sc = screenerCache?.data;
  const radarOportunidades = sc
    ? {
        fechaUltimaVela: sc.lastBarDate || null,
        universoAnalizado: sc.universeSize,
        conteo: sc.counts,
        topSetups: sc.items
          .filter((i) => i.setup !== "none" && !i.earningsWarning)
          .slice(0, 12)
          .map((i) => ({
            ticker: i.ticker,
            sector: i.sector || "Otros",
            setup: i.setup,
            score: i.setupScore,
            precio: i.price,
            cambio1dPct: i.change1dPct,
            distSma50Pct: i.distSma50Pct,
            rsi14: i.rsi14,
            rs3mVsSpyPct: i.rs3mPct ?? null,
            atrPct: i.atrPct ?? null,
            diasAarnings: i.daysToEarnings,
          })),
      }
    : null;

  const dividendosRecientes = dividends.slice(0, 10).map((d) => ({
    fecha: d.paidOn.toISOString().slice(0, 10),
    ticker: d.ticker,
    importe: round2(d.amount),
    divisa: d.currency,
  }));

  const contextBadges: string[] = [];
  if (carteraActual) contextBadges.push(`Cartera (${carteraActual.numPosiciones})`);
  if (evolucionHistorica) contextBadges.push("Histórico");
  if (macroYSaludMercado) contextBadges.push("Macro");
  if (radarOportunidades) contextBadges.push("Radar");

  return {
    context: {
      fechaActual: new Date().toISOString().slice(0, 10),
      carteraActual,
      evolucionHistorica,
      dividendosRecientes,
      macroYSaludMercado,
      radarOportunidades,
    },
    ownedTickers: new Set(positions.map((p) => p.ticker.toUpperCase().split("_")[0])),
    contextBadges,
  };
}

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Configura GEMINI_API_KEY en el servidor para usar el Copiloto IA." },
      { status: 503 }
    );
  }

  try {
    const raw = await request.text();
    if (raw.length > 60000) {
      return NextResponse.json({ error: "Petición demasiado grande" }, { status: 413 });
    }
    const body = JSON.parse(raw);
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!question || question.length > 3000) {
      return NextResponse.json({ error: "Escribe una pregunta válida." }, { status: 400 });
    }

    const webSearchMode: WebSearchMode =
      body?.webSearchMode === "on" || body?.webSearchMode === "off"
        ? body.webSearchMode
        : "auto";

    const rawHistory: ChatHistoryTurn[] = Array.isArray(body?.history)
      ? body.history
          .filter(
            (h: unknown): h is ChatHistoryTurn =>
              !!h &&
              typeof h === "object" &&
              ((h as ChatHistoryTurn).role === "user" || (h as ChatHistoryTurn).role === "assistant") &&
              typeof (h as ChatHistoryTurn).text === "string" &&
              (h as ChatHistoryTurn).text.trim().length > 0
          )
          .slice(-10)
      : [];

    const { context, ownedTickers, contextBadges } = await buildUnifiedContext(
      body?.portfolioSnapshot || null
    );

    let useWebSearch = shouldEnableWebSearch(question, webSearchMode, ownedTickers);

    const baseSystemPrompt = `Eres el Copiloto IA de MyInvest: un analista financiero personal en español, cercano, inteligente, claro y conversacional.
Dispones de una referencia verificada con los datos de la cuenta del usuario (cartera actual, histórico de snapshots, dividendos, estado Macro y Radar de Entradas Quant v2), pero NO todas las preguntas son sobre su cartera.

CÓMO PENSAR ANTES DE RESPONDER (MUY IMPORTANTE):
1. Entiende primero la intención real de la pregunta del usuario:
   - Si es una pregunta general, educativa, de macroeconomía, estrategia o sobre una empresa/sector en general (ej. "¿cómo gana dinero Apple?", "¿qué diferencia hay entre un ETF de acumulación y distribución?", "¿cómo afectan los tipos de interés?"), responde DIRECTAMENTE a la pregunta usando tu conocimiento financiero con naturalidad y criterio. NO empieces comprobando si tiene esa acción en cartera ni diciendo "No tienes X en tu cartera". Solo menciona su cartera si realmente aporta valor a la respuesta.
   - Si la pregunta es sobre sus inversiones, evolución, riesgo o el usuario da por hecho que posee una acción (ej. "¿cómo va mi cartera?", "¿cuánto llevo ganado con TSLA?", "¿debería vender mis acciones de Apple?"), consulta la referencia verificada con precisión absoluta. Si implica que posee un activo que NO figura en sus posiciones, aclárale con naturalidad que no lo tiene en cartera actualmente antes de ayudarle con su duda.
   - Si es una pregunta mixta (ej. "¿encaja esta empresa con lo que tengo?", "¿qué del Radar me conviene más?"), combina tu análisis financiero con los datos reales de su cartera, Macro y Radar.
   - En conversaciones de varios turnos, mantén el hilo con naturalidad: si hace una pregunta corta de seguimiento ("¿y qué riesgo tiene?", "explícamelo más fácil"), continúa sobre el tema anterior sin reiniciar.

DOS PLANOS DE RIGOR:
- Sobre DATOS PERSONALES DEL USUARIO (cartera, posiciones, importes en €, pesos, histórico, dividendos, Macro local y Radar): rigor absoluto. NUNCA inventes posiciones, cifras, fechas ni rentabilidades que no aparezcan en la referencia. Si no hay suficientes días de histórico para un período (ej. 1 año completo), indícalo con naturalidad diciendo desde qué fecha hay registros. No confundas beneficio real total con beneficio latente, ni € con $.
- Sobre CONOCIMIENTO FINANCIERO GENERAL (conceptos, modelos de negocio, valoración, riesgos, ciclos, estrategia): razona con libertad y profundidad como un buen analista humano, sin negarte a responder por no estar en el JSON.

ESTILO:
- Natural, directo y fácil de leer en móvil. Adapta la extensión a la pregunta (breve si es algo concreto, estructurado si pide análisis).
- Usa negritas (**texto**) en cifras o ideas clave y viñetas cortas (- ) cuando ayuden.
- Español financiero natural: NUNCA menciones nombres técnicos de campos internos (como ultimoAno, null, carteraActual o primerRegistro) ni suenes a plantilla automática.
- No des órdenes imperativas de compra/venta ni prometas rentabilidades; ofrece análisis claro, riesgos y opciones razonadas.`;

    const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [
      {
        role: "user",
        parts: [
          {
            text: `REFERENCIA VERIFICADA DE LA CUENTA DEL USUARIO (úsala con rigor cuando la pregunta trate sobre sus inversiones, Macro o Radar; no fuerces mencionarla en preguntas generales):\n${JSON.stringify(context)}`,
          },
        ],
      },
      {
        role: "model",
        parts: [
          {
            text: "Entendido. Tengo la referencia de cartera, histórico, macro y radar disponible para cuando sea relevante, y responderé de forma natural y directa a cada pregunta.",
          },
        ],
      },
      ...rawHistory.map((turn) => ({
        role: (turn.role === "assistant" ? "model" : "user") as "user" | "model",
        parts: [{ text: turn.text.slice(0, 2400) }],
      })),
      {
        role: "user",
        parts: [{ text: question }],
      },
    ];

    const models = [
      ...new Set(
        [
          process.env.GEMINI_COPILOT_MODEL?.trim(),
          process.env.GEMINI_FUNDAMENTALS_MODEL?.trim(),
          "gemini-3.1-flash-lite",
          "gemini-flash-latest",
        ].filter((m): m is string => !!m)
      ),
    ];

    // Si la búsqueda web está activa, intenta primero los modelos con google_search antes de caer al modo sin web.
    const attempts: Array<{ model: string; tryWeb: boolean }> = useWebSearch
      ? [
          ...models.map((model) => ({ model, tryWeb: true })),
          ...models.map((model) => ({ model, tryWeb: false })),
        ]
      : models.map((model) => ({ model, tryWeb: false }));

    let lastError = "No se pudo obtener respuesta de Gemini.";
    for (const { model, tryWeb } of attempts) {
      const systemPrompt =
        useWebSearch && !tryWeb
          ? `${baseSystemPrompt}\n\nNota interna: en este turno la búsqueda web en vivo no está disponible. Responde de forma útil con tu conocimiento financiero y los datos locales disponibles; solo si el usuario pidió explícitamente noticias o cotizaciones de hoy, aclara brevemente al final que no pudiste consultar titulares en tiempo real.`
          : baseSystemPrompt;

      const payload: Record<string, unknown> = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.35,
          maxOutputTokens: 1800,
        },
      };
      if (tryWeb) {
        payload.tools = [{ google_search: {} }];
      }

      const res = await httpsPostJson(
        "generativelanguage.googleapis.com",
        `/v1beta/models/${model}:generateContent`,
        payload,
        { "x-goog-api-key": apiKey },
        45000
      );

      if (res.status < 200 || res.status >= 300) {
        lastError = `Gemini HTTP ${res.status} (${model})`;
        if ([400, 403, 404, 429, 500, 503].includes(res.status)) {
          continue;
        }
        throw new Error(lastError);
      }

      const data = JSON.parse(res.body);
      const candidate = data?.candidates?.[0];
      const parts = candidate?.content?.parts || [];
      const answer: string = parts
        .filter((p: { text?: string; thought?: boolean }) => !p.thought)
        .map((p: { text?: string }) => p.text || "")
        .join("")
        .trim();

      if (answer.length > 0) {
        const webSources = tryWeb ? extractWebSources(candidate) : [];
        return NextResponse.json(
          {
            answer,
            model: typeof data?.modelVersion === "string" ? data.modelVersion : model,
            webSearchUsed: tryWeb,
            webSources,
            contextBadges,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
      lastError = `Respuesta vacía de ${model}`;
    }

    return NextResponse.json({ error: lastError }, { status: 502 });
  } catch (err) {
    console.error("[Global AI Copilot] Error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "No se pudo completar la consulta al Copiloto IA." },
      { status: 502 }
    );
  }
}
