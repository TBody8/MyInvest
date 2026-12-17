import { execFile } from "child_process";
import https from "https";
import { promisify } from "util";
import path from "path";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";
import { loadFundamentals } from "@/lib/fundamentalsServer";
import {
  loadOpportunityScreener,
  type OpportunityScreenerData,
  type ScreenerItem,
} from "@/lib/opportunityScreener";
import { loadMarketBreadth } from "@/lib/marketBreadthServer";
import { resolveMarketSymbol } from "@/lib/quotes";
import type { MarketBreadthData } from "@/app/api/macro/breadth/route";

const execAsync = promisify(execFile);
const PYTHON_BIN = process.env.PYTHON_BIN || (process.platform === "win32" ? "python" : "python3");

const COOLDOWN_CACHE_KEY = "telegram-radar-cooldown-v1";
const COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 días por ticker

type CooldownMap = Record<string, number>;

export interface TelegramConfigStatus {
  configured: boolean;
  hasBotToken: boolean;
  hasChatId: boolean;
  hasGeminiKey: boolean;
}

export function redactSecrets(message: string): string {
  return message
    .replace(/\/bot[^/\s]+/gi, "/bot[REDACTED]")
    .replace(/key=[^&\s]+/gi, "key=[REDACTED]");
}

export function getTelegramConfigStatus(): TelegramConfigStatus {
  const hasBotToken = !!process.env.TELEGRAM_BOT_TOKEN?.trim();
  const hasChatId = !!process.env.TELEGRAM_CHAT_ID?.trim();
  const hasGeminiKey = !!process.env.GEMINI_API_KEY?.trim();
  return {
    configured: hasBotToken && hasChatId && hasGeminiKey,
    hasBotToken,
    hasChatId,
    hasGeminiKey,
  };
}

async function readCooldownMap(): Promise<CooldownMap> {
  const cached = await readFundamentalsCache<CooldownMap>(COOLDOWN_CACHE_KEY).catch(() => null);
  if (!cached?.data || typeof cached.data !== "object") return {};
  const now = Date.now();
  const clean: CooldownMap = {};
  for (const [ticker, ts] of Object.entries(cached.data)) {
    if (typeof ts === "number" && now - ts < COOLDOWN_MS) {
      clean[ticker.toUpperCase()] = ts;
    }
  }
  return clean;
}

async function markTickersSent(tickers: string[]): Promise<void> {
  if (tickers.length === 0) return;
  const map = await readCooldownMap();
  const now = Date.now();
  for (const t of tickers) {
    map[t.toUpperCase()] = now;
  }
  await refreshFundamentalsCache(COOLDOWN_CACHE_KEY, async () => map);
}

function escapeTelegramHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Permite únicamente <b>, <i>, <code> balanceadas y cierra automáticamente
 * cualquier etiqueta abierta tras truncar para evitar HTTP 400 de Telegram.
 */
function sanitizeTelegramHtml(raw: string): string {
  const clipped = raw.trim().slice(0, 3850).replace(/<[^>]*$/, "");
  const tokenRe = /<(\/?)(b|i|code)>/gi;
  const stack: string[] = [];
  let out = "";
  let lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(clipped)) !== null) {
    out += escapeTelegramHtml(clipped.slice(lastIndex, match.index));
    const isClose = match[1] === "/";
    const tag = match[2].toLowerCase();

    if (!isClose) {
      stack.push(tag);
      out += `<${tag}>`;
    } else if (stack.length > 0 && stack[stack.length - 1] === tag) {
      stack.pop();
      out += `</${tag}>`;
    }
    // Etiquetas de cierre huérfanas se descartan silenciosamente
    lastIndex = tokenRe.lastIndex;
  }

  out += escapeTelegramHtml(clipped.slice(lastIndex));
  while (stack.length > 0) {
    const tag = stack.pop()!;
    out += `</${tag}>`;
  }
  return out.trim();
}

function stripHtmlTags(html: string): string {
  return html
    .replace(/<\/?(?:b|i|code)>/gi, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim()
    .slice(0, 3950);
}

async function loadHeadlinesForTelegram(symbol: string, name: string) {
  try {
    const args = [path.join(process.cwd(), "src/lib/get_company_news.py"), symbol];
    if (name) args.push(name);
    const { stdout } = await execAsync(PYTHON_BIN, args, {
      timeout: 12000,
      maxBuffer: 2 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout.trim());
    return Array.isArray(parsed?.items) ? parsed.items.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function computeSuggestedLevels(item: ScreenerItem) {
  const entry = item.price ?? 0;
  if (entry <= 0) {
    return null;
  }
  const atr = item.atr14 != null && item.atr14 > 0 ? item.atr14 : null;
  let stop = Number((entry * 0.94).toFixed(2));

  if (atr) {
    const atrStop = entry - atr * 1.5;
    const smaStop =
      item.sma50 != null && item.sma50 < entry * 0.99 ? item.sma50 - atr * 0.4 : atrStop;
    const rawStop = Math.min(atrStop, smaStop);
    stop = Number(Math.min(entry * 0.98, Math.max(entry * 0.88, rawStop)).toFixed(2));
  } else if (item.sma50 != null && item.sma50 < entry * 0.99 && item.sma50 > entry * 0.85) {
    stop = Number(Math.min(entry * 0.98, item.sma50 * 0.985).toFixed(2));
  }

  const riskPerShare = Math.max(entry - stop, entry * 0.015);
  const stopDistPct = Number(((riskPerShare / entry) * 100).toFixed(1));
  const target2R = Number((entry + riskPerShare * 2).toFixed(2));
  // Peso orientativo topado al 12% y cálculo del riesgo real exacto sobre cartera
  const suggestedWeightPct = Math.min(12, Math.max(3, Math.round(100 / Math.max(stopDistPct, 4))));
  const actualPortfolioRiskPct = Number(((suggestedWeightPct * stopDistPct) / 100).toFixed(2));

  return {
    entry,
    stop,
    stopDistPct,
    target2R,
    suggestedWeightPct,
    actualPortfolioRiskPct,
  };
}

function httpsPostJson(
  hostname: string,
  reqPath: string,
  payload: unknown,
  extraHeaders: Record<string, string> = {},
  timeoutMs = 35000
): Promise<{ status: number; body: string }> {
  const raw = JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname,
        path: reqPath,
        method: "POST",
        family: 4, // Evita timeouts IPv6 en Node/Windows/Docker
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
    req.on("error", (err) => reject(new Error(redactSecrets(err.message))));
    req.write(raw);
    req.end();
  });
}

async function generateTelegramMemoWithGemini(payload: Record<string, unknown>): Promise<{
  html: string;
  model: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error("GEMINI_API_KEY no configurada");

  const models = [
    ...new Set(
      [
        process.env.GEMINI_TELEGRAM_MODEL?.trim(),
        process.env.GEMINI_FUNDAMENTALS_MODEL?.trim(),
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash-lite",
        "gemini-flash-latest",
      ].filter((m): m is string => !!m)
    ),
  ];

  const systemPrompt = `Eres un analista financiero institucional que redacta alertas de potenciales entradas en acciones para Telegram en español, con rigor sobrio y alta densidad informativa (estilo mesa de análisis / Boring Capital).

REGLAS ESTRICTAS:
1. USA EXCLUSIVAMENTE los datos proporcionados en el JSON de entrada. CERO alucinaciones: nunca inventes cifras, bancos de inversión, precios objetivo, fechas ni noticias que no estén en el JSON. Si falta un dato, omítelo con naturalidad.
2. Formato HTML limpio compatible con Telegram: usa SOLO <b>...</b>, <i>...</i> y <code>...</code> (NO uses Markdown como ** ni ###).
3. Longitud ideal: entre 1.100 y 2.100 caracteres (claro, escaneable desde el móvil, sin relleno).
4. Sigue EXACTAMENTE esta estructura:

🟢 <b>Potencial entrada · $TICKER</b> (Nombre)
Precio: <code>$XX,XX</code> · Setup: <b>Pullback SMA 50</b> (o <b>Breakout 52s</b>)

👉 <b>Fundamentales y valoración:</b> 2-3 frases conectando crecimiento, márgenes, caja libre/deuda y valoración (PER, Forward PER, EV/EBITDA, dividendo) usando solo los números reales disponibles.

👉 <b>Catalizadores, analistas y macro:</b> 2 frases integrando consenso/precio objetivo si existe, los titulares recientes más relevantes (si los hay) y el régimen macro actual.

👉 <b>Lectura técnica:</b> 2-3 frases describiendo la estructura actual (medias 50/200, RSI, ADX, Fuerza Relativa 3M frente a SPY, volumen relativo y distancia a máximos 52s).

<b>Consideraciones clave:</b>
• <b>Stop Loss:</b> zona de <code>$XX,XX</code> (-X,X%). Explica qué nivel técnico/estructura invalidaría la idea si se pierde.
• <b>Riesgo:</b> indica nivel (<b>BAJO / MEDIO / ALTO / MUY ALTO</b>) justificado por ATR diario, beta y régimen macro.
• <b>Tamaño orientativo:</b> ~X% de cartera (riesgo real aproximado del Y% sobre cartera según gestionRiesgoSugerida.actualPortfolioRiskPct).
• <b>Horizonte y Earnings:</b> plazo orientativo (ej. 2–8 semanas o 4–12 semanas) y fecha de próximos resultados si figura en el JSON (si no consta fecha de resultados, indica brevemente comprobar calendario antes de entrar).

<i>Nota: análisis automatizado sobre datos verificados de tu radar. No constituye recomendación financiera.</i>`;

  let lastError = "Error llamando a Gemini";
  for (const model of models) {
    try {
      const res = await httpsPostJson(
        "generativelanguage.googleapis.com",
        `/v1beta/models/${model}:generateContent`,
        {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
          generationConfig: {
            temperature: 0.25,
            maxOutputTokens: 1600,
          },
        },
        { "x-goog-api-key": apiKey },
        45000
      );

      if (res.status < 200 || res.status >= 300) {
        lastError = `Gemini HTTP ${res.status} (${model})`;
        if ([404, 429, 500, 503].includes(res.status)) continue;
        throw new Error(lastError);
      }

      const body = JSON.parse(res.body);
      const parts = body?.candidates?.[0]?.content?.parts || [];
      const text: string = parts
        .filter((p: { text?: string; thought?: boolean }) => !p.thought)
        .map((p: { text?: string }) => p.text || "")
        .join("")
        .trim();

      if (text.length > 100) {
        return { html: sanitizeTelegramHtml(text), model };
      }
      lastError = `Respuesta vacía de ${model}`;
    } catch (err) {
      lastError = redactSecrets(err instanceof Error ? err.message : String(err));
    }
  }

  throw new Error(lastError);
}

export async function sendTelegramMessage(htmlText: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    throw new Error("Configura TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID en el servidor.");
  }

  const res = await httpsPostJson(
    "api.telegram.org",
    `/bot${token}/sendMessage`,
    {
      chat_id: chatId,
      text: htmlText,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    },
    {},
    15000
  );

  if (res.status === 400 && /parse entities/i.test(res.body)) {
    // Fallback seguro a texto plano si alguna entidad HTML fuese rechazada
    const plainRes = await httpsPostJson(
      "api.telegram.org",
      `/bot${token}/sendMessage`,
      {
        chat_id: chatId,
        text: stripHtmlTags(htmlText),
        disable_web_page_preview: true,
      },
      {},
      15000
    );
    if (plainRes.status >= 200 && plainRes.status < 300) return;
    throw new Error(`Telegram API HTTP ${plainRes.status}`);
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Telegram API HTTP ${res.status}: ${redactSecrets(res.body.slice(0, 140))}`);
  }
}

function daysUntilIsoDate(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(`${iso}T12:00:00Z`);
  if (!Number.isFinite(parsed)) return null;
  const today = new Date();
  today.setUTCHours(12, 0, 0, 0);
  return Math.round((parsed - today.getTime()) / 86_400_000);
}

export async function buildAndSendRadarAlertForItem(
  item: ScreenerItem,
  breadth: MarketBreadthData | null,
  options?: { enforceEarningsGuard?: boolean }
): Promise<{ ticker: string; model: string } | null> {
  const levels = computeSuggestedLevels(item);
  if (!levels) {
    throw new Error(`Precio no válido para ${item.ticker}`);
  }

  const symbol = await resolveMarketSymbol(item.ticker).catch(() => item.ticker);
  const [core, valuation] = await Promise.all([
    loadFundamentals(item.ticker, "annual", "core", { allowStale: true }).catch(() => null),
    loadFundamentals(item.ticker, "annual", "valuation", { allowStale: true }).catch(() => null),
  ]);

  const profile = core?.data?.profile;
  const earningsDate = item.nextEarningsDate || profile?.nextEarningsDate || null;
  const daysToEarnings = item.daysToEarnings ?? daysUntilIsoDate(earningsDate);

  // Doble guardia anti-earnings para alertas automáticas usando también profile.nextEarningsDate
  if (
    options?.enforceEarningsGuard &&
    daysToEarnings != null &&
    daysToEarnings >= -1 &&
    daysToEarnings <= 10
  ) {
    return null;
  }

  const companyName = profile?.name || item.ticker;
  const headlines = await loadHeadlinesForTelegram(symbol, companyName);
  const latestFin = core?.data?.history?.filter((p) => !p.isForecast).at(-1) || null;
  const val = valuation?.data?.valuation || core?.data?.valuation || null;

  const payload = {
    empresa: {
      ticker: item.ticker,
      nombre: companyName,
      sector: profile?.sector || item.sector || null,
      industria: profile?.industry || null,
      marketCap: profile?.marketCap || null,
    },
    tecnico: {
      setup:
        item.setup === "breakout"
          ? "Breakout 52s"
          : item.setup === "pullback"
            ? "Pullback SMA 50"
            : "Seguimiento",
      setupScore: item.setupScore,
      precioActual: item.price,
      cambio1dPct: item.change1dPct,
      sma50: item.sma50,
      sma200: item.sma200,
      distSma50Pct: item.distSma50Pct,
      distSma200Pct: item.distSma200Pct,
      rsi14: item.rsi14,
      adx14: item.adx14,
      atr14: item.atr14,
      atrPctDiario: item.atrPct,
      volumenRelativo20d: item.relVolume,
      fuerzaRelativa3mVsSpyPct: item.rs3mPct ?? null,
      maximo52s: item.high52w,
      distMaximo52sPct: item.pctFromHigh52w,
      proximosEarnings: earningsDate,
      diasHastaEarnings: daysToEarnings,
    },
    gestionRiesgoSugerida: levels,
    fundamentales: latestFin
      ? {
          periodo: latestFin.period,
          ingresosYoYPct: latestFin.revenueYoY,
          beneficioNetoYoYPct: latestFin.netIncomeYoY,
          bpaYoYPct: latestFin.epsYoY,
          margenOperativoPct: latestFin.operatingMargin,
          margenNetoPct: latestFin.netMargin,
          margenFcfPct: latestFin.fcfMargin,
          roePct: latestFin.roe,
          roicPct: latestFin.roic,
          deudaNetaEbitda: latestFin.netDebtToEbitda,
        }
      : null,
    valoracionYAnalistas: val
      ? {
          perTtm: val.trailingPE,
          forwardPer: val.forwardPE,
          evToEbitda: val.enterpriseToEbitda,
          dividendYieldPct: val.dividendYield,
          beta: val.beta,
          precioObjetivoMedio: val.targetMeanPrice,
          recomendacion: val.recommendationKey,
          numAnalistas: val.numberOfAnalystOpinions,
        }
      : null,
    noticiasRecientes: headlines.map(
      (h: { title?: string; publishedAt?: string; publisher?: string }) => ({
        fecha: h.publishedAt ? String(h.publishedAt).slice(0, 10) : "reciente",
        fuente: h.publisher || "",
        titular: h.title || "",
      })
    ),
    contextoMacro: breadth
      ? {
          diagnostico: breadth.diagnosis.label,
          resumen: breadth.diagnosis.summary,
          pctSobreSma50: breadth.breadth.pctAboveSma50,
          riskOnRatios: `${breadth.risk.riskOnCount}/${breadth.risk.totalRatios}`,
        }
      : null,
  };

  const { html, model } = await generateTelegramMemoWithGemini(payload);
  await sendTelegramMessage(html);
  return { ticker: item.ticker, model };
}

/**
 * Ejecución nocturna ultra-selectiva:
 * - Refresca breadth si tiene >6h para que la protección Risk-Off nunca quede ciega.
 * - Máx 2 alertas/día (1 en Risk-Off), máx 1 alerta por sector, score >= 78 (>= 84 en Risk-Off),
 *   sin Earnings en <=10d y cooldown de 14 días guardado inmediatamente tras cada envío.
 * - Los envíos manuales (specificTicker) NO contaminan el cooldown automático.
 */
export async function runDailyTelegramRadarAlerts(options?: {
  forceManual?: boolean;
  specificTicker?: string;
  preloadedScreener?: OpportunityScreenerData;
  preloadedBreadth?: MarketBreadthData | null;
}): Promise<{
  sent: Array<{ ticker: string; model: string }>;
  skippedReason?: string;
}> {
  const status = getTelegramConfigStatus();
  if (!status.configured) {
    return {
      sent: [],
      skippedReason: "Falta configurar TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID o GEMINI_API_KEY.",
    };
  }

  const breadth =
    options?.preloadedBreadth !== undefined
      ? options.preloadedBreadth
      : await loadMarketBreadth(false);

  // Envío manual de un ticker concreto desde el drawer del Radar
  if (options?.specificTicker) {
    const clean = options.specificTicker.trim().toUpperCase();
    // Primero buscar en el caché base sin re-descargar todo el universo
    let screener = options.preloadedScreener || (await loadOpportunityScreener([], false));
    let found = screener.items.find((i) => i.ticker.toUpperCase() === clean);
    if (!found) {
      screener = await loadOpportunityScreener([clean], false);
      found = screener.items.find((i) => i.ticker.toUpperCase() === clean);
    }
    if (!found) {
      throw new Error(`No se encontraron datos técnicos para ${clean} en el radar.`);
    }
    const result = await buildAndSendRadarAlertForItem(found, breadth, {
      enforceEarningsGuard: false,
    });
    return { sent: result ? [result] : [] };
  }

  const screener = options?.preloadedScreener || (await loadOpportunityScreener([], false));
  const isRiskOff = breadth?.diagnosis?.tone === "rose";
  const minScore = isRiskOff ? 78 : 70;
  const maxAlerts = isRiskOff ? 1 : 2;
  const cooldown = options?.forceManual ? {} : await readCooldownMap();

  const pool = screener.items.filter((item) => {
    if (item.setup === "none") return false;
    if (item.earningsWarning) return false;
    if (item.setupScore < minScore) return false;
    if (cooldown[item.ticker.toUpperCase()]) return false;
    return true;
  });

  if (pool.length === 0) {
    return {
      sent: [],
      skippedReason: `Ningún valor superó hoy el corte selectivo (score ≥ ${minScore}, sin Earnings ≤10d y fuera de cooldown 14d).`,
    };
  }

  // Diversificación: máximo 1 alerta por sector en el mismo día
  const sent: Array<{ ticker: string; model: string }> = [];
  const usedSectors = new Set<string>();

  for (const item of pool) {
    if (sent.length >= maxAlerts) break;
    const sec = (item.sector || "Otros").toLowerCase();
    if (sec !== "otros" && usedSectors.has(sec)) continue;

    const res = await buildAndSendRadarAlertForItem(item, breadth, {
      enforceEarningsGuard: true,
    });
    if (!res) continue;

    sent.push(res);
    usedSectors.add(sec);
    // Persistir cooldown inmediatamente tras cada envío individual
    await markTickersSent([res.ticker]);
  }

  return {
    sent,
    ...(sent.length === 0
      ? { skippedReason: "Los candidatos fueron descartados por proximidad de resultados." }
      : {}),
  };
}
