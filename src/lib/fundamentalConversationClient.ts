"use client";

import type { AnalysisAction, AnalysisResponse, QuizSubmission, SavedThesis, WebSearchMode } from "@/types/fundamentalAnalysis";
import type { FundamentalPeriodType } from "@/types/fundamentals";

export type ConversationState = {
  responses: AnalysisResponse[];
  question: string;
  pendingQuestion: string;
  lastFailedQuestion: string;
  error: string;
  notice: string;
  busy: boolean;
  pending: AnalysisAction | null;
  readOnly: boolean;
  interrupted: boolean;
};
export const EMPTY_CONVERSATION: ConversationState = {
  responses: [],
  question: "",
  pendingQuestion: "",
  lastFailedQuestion: "",
  error: "",
  notice: "",
  busy: false,
  pending: null,
  readOnly: false,
  interrupted: false,
};
const PREFIX = "fundamental-conversation-v1:";
const DRAFT_PREFIX = "fundamental-draft-v1:";
const entries = new Map<string, ConversationState>();
const hydrated = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
export const conversationKey = (ticker: string, period: FundamentalPeriodType) => `${ticker.toUpperCase()}:${period}`;
export const getConversation = (key: string) => entries.get(key) || EMPTY_CONVERSATION;

export function subscribeConversation(key: string, listener: () => void) {
  const set = listeners.get(key) || new Set();
  set.add(listener); listeners.set(key, set);
  return () => { set.delete(listener); if (!set.size) listeners.delete(key); };
}
function publish(key: string, patch: Partial<ConversationState>, persist = true) {
  const value = { ...getConversation(key), ...patch };
  entries.set(key, value);
  if (persist) save(key, value);
  listeners.get(key)?.forEach(listener => listener());
  return value;
}
function save(key: string, state: ConversationState) {
  if (typeof window === "undefined") return;
  const last = state.responses.at(-1);
  try {
    // Store the financial snapshot once, not once per turn.
    localStorage.setItem(PREFIX + key, JSON.stringify({
      version: 1, savedAt: Date.now(), question: state.question, snapshot: last?.snapshot,
      sessionId: last?.sessionId, expiresAt: last?.expiresAt,
      persistenceNotice: last?.persistenceNotice,
      readOnly: state.readOnly,
      turns: state.responses.map(r => ({
        turn: r.turn, model: r.model, thesisIncluded: r.thesisIncluded,
        personalFacts: r.snapshot.facts.filter(f => f.origin === "personal"),
      })),
      interrupted: state.busy,
    }));
    const keys = Object.keys(localStorage).filter(k => k.startsWith(PREFIX));
    const dates = keys.map(k => {
      try { return { key: k, at: Number(JSON.parse(localStorage.getItem(k) || "{}").savedAt) || 0 }; }
      catch { return { key: k, at: 0 }; }
    }).sort((a, b) => b.at - a.at);
    for (const old of dates.slice(30)) localStorage.removeItem(old.key);
  } catch {
    // Keep the in-memory conversation and show that reload persistence failed.
    entries.set(key, { ...state, notice: "El navegador no permite guardar esta conversación. Se conserva mientras esta pestaña siga abierta." });
  }
}

export function hydrateConversation(ticker: string, period: FundamentalPeriodType) {
  const key = conversationKey(ticker, period);
  if (hydrated.has(key) || typeof window === "undefined") return getConversation(key);
  hydrated.add(key);
  let draft = "";
  try {
    draft = (localStorage.getItem(DRAFT_PREFIX + key) || "").slice(0, 3000);
  } catch {
    draft = "";
  }
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) {
      return draft ? publish(key, { question: draft }, false) : getConversation(key);
    }
    const saved = JSON.parse(raw);
    if (saved.version !== 1 || !Array.isArray(saved.turns) || saved.turns.length > 20
      || (saved.turns.length && (String(saved.snapshot?.ticker || "").toUpperCase() !== ticker.toUpperCase() || saved.snapshot?.period !== period
        || typeof saved.sessionId !== "string" || saved.turns.some((r: { turn?: AnalysisResponse["turn"] }) =>
          typeof r.turn?.answer?.summary?.text !== "string" || !Array.isArray(r.turn?.answer?.sections))))) {
      throw new Error("Invalid saved conversation");
    }
    const responses = saved.turns.map((r: Pick<AnalysisResponse, "turn" | "model" | "thesisIncluded"> & { personalFacts?: AnalysisResponse["snapshot"]["facts"] }) => ({
      turn: r.turn, model: r.model, thesisIncluded: r.thesisIncluded,
      snapshot: { ...saved.snapshot, facts: [...saved.snapshot.facts.filter((f: AnalysisResponse["snapshot"]["facts"][number]) => f.origin !== "personal"), ...(r.personalFacts || [])] },
      sessionId: saved.sessionId,
      expiresAt: saved.expiresAt, persistenceNotice: saved.persistenceNotice,
    })) as AnalysisResponse[];
    const restoredQuestion = draft || (typeof saved.question === "string" ? saved.question.slice(0, 3000) : "");
    return publish(key, {
      responses, question: restoredQuestion,
      readOnly: !!saved.readOnly || (!!saved.expiresAt && saved.expiresAt <= Date.now()),
      interrupted: !!saved.interrupted,
      error: saved.interrupted ? "La última consulta se interrumpió al salir. No se volverá a enviar automáticamente." : "",
    }, false);
  } catch {
    return publish(key, { question: draft, error: "No se pudo restaurar la conversación guardada. Puedes iniciar una nueva lectura.", interrupted: true }, false);
  }
}
// Persist draft text in its own tiny key (O(1)) instead of serializing the whole snapshot + pruning 30 conversations on every keystroke.
export function setConversationQuestion(key: string, question: string) {
  publish(key, { question }, false);
  if (typeof window === "undefined") return;
  try {
    if (question) localStorage.setItem(DRAFT_PREFIX + key, question.slice(0, 3000));
    else localStorage.removeItem(DRAFT_PREFIX + key);
  } catch {
    // Ignore storage errors for transient drafts.
  }
}
export function setConversationError(key: string, error: string) { publish(key, { error }, false); }

/** Requests belong to the conversation, not the mounted drawer. Navigating
 * away does not abort a paid generation or discard its result.
 */
export async function sendConversation(
  ticker: string,
  period: FundamentalPeriodType,
  action: AnalysisAction,
  thesis?: SavedThesis,
  quizSubmission?: QuizSubmission,
  overrideQuestion?: string,
  webSearchMode?: WebSearchMode,
) {
  const key = conversationKey(ticker, period);
  const state = hydrateConversation(ticker, period);
  const current = state.responses.at(-1);
  if (state.busy || (action === "analyze" && current) || (action !== "analyze" && (!current || state.readOnly))) return;
  const trimmedQuestion = action === "chat" ? (overrideQuestion ?? state.question).trim() : "";
  if (action === "chat" && !trimmedQuestion) return;
  if (action === "grade_quiz" && (!quizSubmission || !quizSubmission.questions.length)) return;

  if (action === "chat" && typeof window !== "undefined") {
    try { localStorage.removeItem(DRAFT_PREFIX + key); } catch { /* ignore */ }
  }
  publish(key, {
    busy: true,
    pending: action,
    error: "",
    interrupted: false,
    ...(action === "chat"
      ? { question: "", pendingQuestion: trimmedQuestion, lastFailedQuestion: "" }
      : { lastFailedQuestion: "" }),
  });
  try {
    const response = await fetch("/api/ai/fundamentals", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticker, period, action,
        ...(current ? { sessionId: current.sessionId } : {}),
        ...(action === "chat" ? { question: trimmedQuestion, ...(webSearchMode ? { webSearchMode } : {}) } : {}),
        ...(action === "review" && thesis ? { thesis, thesisConsent: true } : {}),
        ...(action === "grade_quiz" && quizSubmission ? { quizSubmission } : {}),
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      if (body.code === "SESSION_EXPIRED" || body.code === "TURN_LIMIT") publish(key, { readOnly: true }, false);
      throw new Error(body.error || "No se pudo obtener la segunda lectura.");
    }
    const next = body as AnalysisResponse;
    if (next.snapshot.ticker.toUpperCase() !== ticker.toUpperCase() || next.snapshot.period !== period) {
      throw new Error("La respuesta no corresponde a esta empresa y período.");
    }
    publish(key, {
      responses: [...getConversation(key).responses, next],
      pendingQuestion: "",
      lastFailedQuestion: "",
    });
    return next;
  } catch (error) {
    publish(
      key,
      {
        error: error instanceof Error ? error.message : "No se pudo completar la consulta.",
        pendingQuestion: "",
        ...(action === "chat" ? { lastFailedQuestion: trimmedQuestion } : {}),
      },
      false,
    );
  } finally {
    publish(key, { busy: false, pending: null, pendingQuestion: "" });
  }
}

export async function deleteConversation(ticker: string, period: FundamentalPeriodType) {
  const key = conversationKey(ticker, period), state = getConversation(key);
  if (state.busy) return false;
  const last = state.responses.at(-1);
  if (last) {
    try {
      const response = await fetch(`/api/ai/fundamentals?sessionId=${encodeURIComponent(last.sessionId)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("No se pudo borrar la copia del servidor. Vuelve a intentarlo.");
    } catch (error) {
      setConversationError(key, error instanceof Error ? error.message : "No se pudo borrar la conversación.");
      return false;
    }
  }
  try {
    localStorage.removeItem(PREFIX + key);
    localStorage.removeItem(DRAFT_PREFIX + key);
  }
  catch {
    setConversationError(key, "No se pudo borrar la copia del navegador. Comprueba sus permisos de almacenamiento.");
    return false;
  }
  publish(key, { ...EMPTY_CONVERSATION }, false);
  return true;
}
