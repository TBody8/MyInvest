"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  BookCheck,
  CheckCircle2,
  ExternalLink,
  Globe,
  HelpCircle,
  Loader2,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { FundamentalPeriodType, FundamentalSubmenuTab } from "@/types/fundamentals";
import type {
  AnalysisAction,
  AnalysisStatement,
  Evidence,
  QuizSubmission,
  SavedThesis,
  SectionKey,
  WebSearchMode,
} from "@/types/fundamentalAnalysis";
import {
  conversationKey,
  deleteConversation,
  EMPTY_CONVERSATION,
  getConversation,
  hydrateConversation,
  sendConversation,
  setConversationError,
  setConversationQuestion,
  subscribeConversation,
} from "@/lib/fundamentalConversationClient";
import {
  THESIS_KEY_PREFIX,
  hasAnyThesisNote,
  parseStoredThesis,
  validateThesisNotes,
} from "@/lib/investmentThesis";
import { formatDecimalEs, formatShortDateEs } from "@/lib/fundamentalFormat";
import { AnalystReadingSkeleton } from "./FundamentalsSkeleton";

export type FundamentalAnalystHandle = { open: () => void };

type Props = {
  ticker: string;
  period: FundamentalPeriodType;
  dataRetrievedAt?: string;
  dataVersion?: string;
  onRefreshData?: () => void;
  onStateChange: (state: { open: boolean; busy: boolean }) => void;
  onNavigateTab?: (tab: FundamentalSubmenuTab) => void;
};

type PendingConfirmation =
  | { kind: "review"; thesis: SavedThesis }
  | { kind: "restart" }
  | { kind: "delete" };

const headings: Record<SectionKey, string> = {
  fortalezas: "Qué está funcionando bien",
  riesgos: "Tensiones y alertas",
  comprobar: "Qué vigilar antes de decidir",
  limites: "Límites del análisis",
  respaldado: "Lo que has razonado bien",
  sin_demostrar: "Lo que aún estás suponiendo",
  contradicciones: "Qué tienes mal y por qué",
  omisiones: "Puntos ciegos que faltan",
  mejoras: "Cómo afinar tu tesis",
  respuesta: "Respuesta",
  preguntas: "Preguntas para comprobar tu lectura",
  aciertos: "Qué has entendido bien",
  correcciones: "Qué corregir o matizar y por qué",
  alcista: "Tesis alcista · Bull",
  bajista: "Tesis bajista · Bear",
  veredicto: "Síntesis y qué desempataría",
  calidad: "Calidad y moat · estilo Buffett–Munger",
  crecimiento: "Crecimiento razonable · estilo Lynch",
  margen_seguridad: "Riesgo y margen de seguridad · estilo Graham–Burry",
};

const sectionAccent: Partial<Record<SectionKey, { border: string; title: string }>> = {
  fortalezas: { border: "border-emerald-400/45", title: "text-emerald-300" },
  respaldado: { border: "border-emerald-400/45", title: "text-emerald-300" },
  aciertos: { border: "border-emerald-400/45", title: "text-emerald-300" },
  alcista: { border: "border-emerald-400/50", title: "text-emerald-300" },
  riesgos: { border: "border-rose-400/45", title: "text-rose-300" },
  contradicciones: { border: "border-rose-400/45", title: "text-rose-300" },
  correcciones: { border: "border-rose-400/45", title: "text-rose-300" },
  bajista: { border: "border-rose-400/50", title: "text-rose-300" },
  comprobar: { border: "border-amber-400/40", title: "text-amber-300" },
  sin_demostrar: { border: "border-amber-400/40", title: "text-amber-300" },
  omisiones: { border: "border-amber-400/40", title: "text-amber-300" },
  margen_seguridad: { border: "border-amber-400/45", title: "text-amber-300" },
  mejoras: { border: "border-sky-400/45", title: "text-sky-300" },
  respuesta: { border: "border-sky-400/45", title: "text-sky-300" },
  veredicto: { border: "border-sky-400/50", title: "text-sky-300" },
  calidad: { border: "border-emerald-400/40", title: "text-emerald-200" },
  crecimiento: { border: "border-violet-400/45", title: "text-violet-300" },
};

const periodLabels: Record<FundamentalPeriodType, string> = {
  annual: "Anual",
  quarterly: "Trimestral",
  ttm: "TTM",
};

const origins: Record<Evidence["origin"], string> = {
  published: "Publicado",
  calculated: "Cálculo",
  provider: "Proveedor",
  coverage: "Cobertura",
  personal: "Nota personal",
  news: "Noticia RSS",
  macro: "Contexto macro",
};

function formatEvidenceValue(fact: Evidence): string {
  if (fact.value == null) return "N/D";
  if (typeof fact.value === "number") {
    const digits = Number.isInteger(fact.value) ? 0 : 2;
    const formatted = formatDecimalEs(fact.value, digits);
    return fact.unit ? `${formatted} ${fact.unit}` : formatted;
  }
  return String(fact.value);
}

const MAX_INLINE_CHIPS = 4;

function Statement({
  statement,
  facts,
  hideEvidence = false,
}: {
  statement: AnalysisStatement;
  facts: Evidence[];
  hideEvidence?: boolean;
}) {
  const evidence = hideEvidence
    ? []
    : statement.evidenceIds
        .map((id) => facts.find((f) => f.id === id))
        .filter((f): f is Evidence => !!f);

  const visibleChips = evidence.slice(0, MAX_INLINE_CHIPS);
  const extraCount = Math.max(0, evidence.length - MAX_INLINE_CHIPS);

  return (
    <div className="space-y-2">
      <p className="text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap break-words font-sans">
        {statement.kind === "hypothesis" && (
          <span className="font-medium text-amber-300">Hipótesis · </span>
        )}
        {statement.kind === "limitation" && (
          <span className="font-medium text-zinc-400">Límite · </span>
        )}
        {statement.text}
      </p>

      {visibleChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Cifras verificadas">
          {visibleChips.map((f) => {
            const valText = formatEvidenceValue(f);
            return (
              <span
                key={f.id}
                title={`${f.label}: ${valText}`}
                className="inline-flex items-baseline gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px] max-w-full min-w-0 overflow-hidden"
              >
                <span className="font-sans text-zinc-400 truncate max-w-[150px] shrink-0">
                  {f.label}
                </span>
                <span className="font-mono tabular-nums text-zinc-100 font-medium truncate min-w-0">
                  {valText}
                </span>
              </span>
            );
          })}
          {extraCount > 0 && (
            <span className="inline-flex items-center rounded-md border border-white/[0.07] bg-white/[0.02] px-2 py-0.5 text-[11px] font-mono tabular-nums text-zinc-400">
              +{extraCount} más
            </span>
          )}
        </div>
      )}

      {evidence.length > 0 && (
        <details className="text-[11px] text-zinc-400">
          <summary className="cursor-pointer hover:text-violet-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/60 rounded w-fit">
            Ver evidencia ({evidence.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {evidence.map((f) => (
              <li
                key={f.id}
                className="rounded-lg border border-white/[0.07] bg-[#080b11]/70 p-2.5 break-words space-y-0.5"
              >
                <span className="text-zinc-400 font-sans block">
                  {f.label}
                  {f.period ? (
                    <>
                      {" · "}
                      <span className="font-mono tabular-nums">{f.period}</span>
                    </>
                  ) : null}
                </span>
                <span className="block text-zinc-100 font-mono tabular-nums font-medium">
                  {formatEvidenceValue(f)}
                </span>
                <span className="block text-zinc-400 text-[11px]">
                  {origins[f.origin]} · <code className="font-mono text-zinc-300">{f.id}</code>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function QuizForm({
  questions,
  disabled,
  alreadyGraded,
  onSubmit,
  focusRing,
}: {
  questions: AnalysisStatement[];
  disabled: boolean;
  alreadyGraded: boolean;
  onSubmit: (submission: QuizSubmission) => void;
  focusRing: string;
}) {
  const [answers, setAnswers] = useState<string[]>(() => questions.map(() => ""));

  useEffect(() => {
    setAnswers((prev) =>
      prev.length === questions.length ? prev : questions.map((_, idx) => prev[idx] ?? ""),
    );
  }, [questions.length]);

  const handleChange = (index: number, value: string) => {
    setAnswers((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled || alreadyGraded) return;
        onSubmit({
          questions: questions.map((q) => q.text),
          answers: answers.map((a) => a.trim()),
        });
      }}
      className="space-y-3"
    >
      {questions.map((item, idx) => (
        <div
          key={idx}
          className="rounded-lg border border-white/[0.07] bg-[#0e131f]/70 p-3 space-y-2"
        >
          <label
            htmlFor={`quiz-answer-${idx}`}
            className="block text-xs font-medium text-zinc-100 leading-relaxed"
          >
            <span className="font-mono tabular-nums text-sky-300 mr-1.5">{idx + 1}.</span>
            {item.text}
          </label>
          {!alreadyGraded && (
            <textarea
              id={`quiz-answer-${idx}`}
              rows={2}
              maxLength={1500}
              disabled={disabled}
              value={answers[idx] ?? ""}
              onChange={(e) => handleChange(idx, e.target.value)}
              placeholder="Escribe tu respuesta breve (o déjala vacía para que te lo explique)…"
              className={`w-full rounded-lg border border-white/[0.1] bg-[#080b11]/80 p-2 text-xs text-zinc-100 placeholder:text-zinc-500 resize-y disabled:opacity-40 ${focusRing}`}
            />
          )}
        </div>
      ))}

      {!alreadyGraded && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-zinc-400">
            Sin pistas previas · la corrección incluye las cifras verificadas.
          </span>
          <button
            type="submit"
            disabled={disabled}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3.5 py-2 text-xs font-medium text-sky-100 hover:bg-sky-500/25 disabled:opacity-40 transition-colors ${focusRing}`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Corregir mis respuestas</span>
          </button>
        </div>
      )}
    </form>
  );
}

async function loadSavedThesis(ticker: string): Promise<SavedThesis | null> {
  // 1. Intentar leer primero de localStorage
  try {
    const upperKey = `${THESIS_KEY_PREFIX}${ticker.toUpperCase()}`;
    const raw = localStorage.getItem(upperKey) ?? localStorage.getItem(`${THESIS_KEY_PREFIX}${ticker}`);
    const parsed = parseStoredThesis(raw);
    if (parsed && hasAnyThesisNote(parsed.notes)) {
      return parsed;
    }
  } catch {
    // Continuar con fallback al servidor
  }

  // 2. Fallback al servidor SQLite (ej. dispositivo nuevo)
  try {
    const res = await fetch(`/api/fundamentals/thesis?ticker=${encodeURIComponent(ticker)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.thesis?.notes) return null;
    const notes = validateThesisNotes(json.thesis.notes);
    if (!hasAnyThesisNote(notes)) return null;
    const updatedAt =
      typeof json.thesis.updatedAt === "string" && Number.isFinite(Date.parse(json.thesis.updatedAt))
        ? json.thesis.updatedAt
        : new Date().toISOString();
    const thesis: SavedThesis = { notes, updatedAt };
    try {
      localStorage.setItem(`${THESIS_KEY_PREFIX}${ticker.toUpperCase()}`, JSON.stringify(thesis));
    } catch {
      // noop
    }
    return thesis;
  } catch {
    return null;
  }
}

const FundamentalAnalyst = forwardRef<FundamentalAnalystHandle, Props>(function FundamentalAnalyst(
  { ticker, period, dataVersion, onRefreshData, onStateChange, onNavigateTab },
  ref,
) {
  const [open, setOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [missingThesis, setMissingThesis] = useState(false);
  const [loadingThesis, setLoadingThesis] = useState(false);
  const [webSearchMode, setWebSearchMode] = useState<WebSearchMode>("auto");

  const cycleWebSearchMode = () => {
    setWebSearchMode((prev) => (prev === "auto" ? "on" : prev === "on" ? "off" : "auto"));
  };

  const key = conversationKey(ticker, period);
  const subscribe = useCallback((listener: () => void) => subscribeConversation(key, listener), [key]);
  const read = useCallback(() => getConversation(key), [key]);
  const {
    responses,
    question,
    pendingQuestion,
    lastFailedQuestion,
    error,
    notice,
    busy,
    pending,
    readOnly,
  } = useSyncExternalStore(
    subscribe,
    read,
    () => EMPTY_CONVERSATION,
  );
  const setQuestion = (value: string) => setConversationQuestion(key, value);
  const setError = useCallback((value: string) => setConversationError(key, value), [key]);

  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const lastEmittedState = useRef<{ open: boolean; busy: boolean } | null>(null);

  const titleId = useId();
  const last = responses.at(-1);
  const stale =
    !!last?.snapshot.coreVersion && !!dataVersion && last.snapshot.coreVersion !== dataVersion;

  useEffect(() => {
    hydrateConversation(ticker, period);
    setPendingConfirm(null);
    setMissingThesis(false);
  }, [ticker, period]);

  useEffect(() => {
    const prev = lastEmittedState.current;
    if (!prev || prev.open !== open || prev.busy !== busy) {
      lastEmittedState.current = { open, busy };
      onStateChangeRef.current({ open, busy });
    }
  }, [open, busy]);

  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  useEffect(() => {
    if (open) {
      end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [responses, pendingQuestion, lastFailedQuestion, busy, error, open]);

  const send = useCallback(
    async (
      action: AnalysisAction,
      thesis?: SavedThesis,
      quizSubmission?: QuizSubmission,
      overrideQuestion?: string,
    ) => {
      await sendConversation(
        ticker,
        period,
        action,
        thesis,
        quizSubmission,
        overrideQuestion,
        action === "chat" ? webSearchMode : undefined,
      );
    },
    [ticker, period, webSearchMode],
  );

  useImperativeHandle(
    ref,
    () => ({
      open() {
        setOpen(true);
        const state = hydrateConversation(ticker, period);
        if (!state.responses.length && !state.busy && !state.interrupted) {
          void send("analyze");
        }
      },
    }),
    [ticker, period, send],
  );

  async function requestReviewThesis() {
    setLoadingThesis(true);
    setMissingThesis(false);
    setPendingConfirm(null);
    try {
      const thesis = await loadSavedThesis(ticker);
      if (!thesis) {
        setMissingThesis(true);
        setError("Primero guarda una tesis en «Mi tesis» para poder contrastarla.");
        return;
      }
      setPendingConfirm({ kind: "review", thesis });
    } catch {
      setError("No se pudo leer tu tesis guardada.");
    } finally {
      setLoadingThesis(false);
    }
  }

  function requestRestart() {
    if (getConversation(key).busy) return;
    const current = getConversation(key).responses.at(-1);
    if (!current) {
      void executeRestart();
      return;
    }
    setPendingConfirm({ kind: "restart" });
  }

  async function executeRestart() {
    setPendingConfirm(null);
    setMissingThesis(false);
    if (!(await deleteConversation(ticker, period))) return;
    await send("analyze");
  }

  async function executeDelete() {
    setPendingConfirm(null);
    setMissingThesis(false);
    await deleteConversation(ticker, period);
  }

  async function executeConfirmedAction() {
    if (!pendingConfirm) return;
    if (pendingConfirm.kind === "review") {
      const { thesis } = pendingConfirm;
      setPendingConfirm(null);
      await send("review", thesis);
      return;
    }
    if (pendingConfirm.kind === "restart") {
      await executeRestart();
      return;
    }
    if (pendingConfirm.kind === "delete") {
      await executeDelete();
    }
  }

  function submitChat() {
    if (question.trim() && last && !busy && !readOnly) {
      setPendingConfirm(null);
      setMissingThesis(false);
      void send("chat");
    }
  }

  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/60 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b101b]";

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={() => setOpen(false)}
      onClose={() => setOpen(false)}
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full sm:w-[560px] max-w-full border-l border-white/[0.08] bg-[#0b101b] text-zinc-100 p-0 backdrop:bg-black/65 font-sans"
    >
      <div className="flex flex-col h-full min-h-0">
        <header className="shrink-0 border-b border-white/[0.07] px-3.5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles aria-hidden="true" className="w-4 h-4 text-violet-300 shrink-0" />
              <h2 id={titleId} className="text-sm font-semibold text-white truncate">
                Analista · <span className="font-mono tabular-nums text-sky-300">{ticker}</span>
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.07] text-[10px] font-mono text-zinc-300 shrink-0">
                {periodLabels[period]}
              </span>
              {last?.thesisIncluded && (
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 text-[10px] font-mono text-sky-300 shrink-0">
                  Con tesis
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={requestRestart}
                title="Nueva lectura independiente"
                aria-label="Nueva lectura"
                className={`grid place-items-center w-8 h-8 rounded-lg text-violet-200 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors ${focusRing}`}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              {last && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPendingConfirm({ kind: "delete" })}
                  title="Borrar conversación"
                  aria-label="Borrar conversación"
                  className={`grid place-items-center w-8 h-8 rounded-lg text-zinc-400 hover:text-rose-300 hover:bg-white/[0.06] disabled:opacity-40 transition-colors ${focusRing}`}
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Cerrar"
                aria-label="Cerrar análisis de IA"
                className={`grid place-items-center w-8 h-8 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors ${focusRing}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {last && !readOnly && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                disabled={busy || loadingThesis}
                onClick={() => void requestReviewThesis()}
                className={`inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] px-2 py-1 text-[11px] font-medium text-zinc-100 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors ${focusRing}`}
              >
                <BookCheck className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
                <span>{loadingThesis ? "Cargando…" : "Tesis"}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPendingConfirm(null);
                  setMissingThesis(false);
                  void send("debate");
                }}
                className={`inline-flex items-center gap-1 rounded-md border border-emerald-400/25 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-1 text-[11px] font-medium text-emerald-200 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors ${focusRing}`}
              >
                <Scale className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>Bull vs. Bear</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPendingConfirm(null);
                  setMissingThesis(false);
                  void send("committee");
                }}
                className={`inline-flex items-center gap-1 rounded-md border border-violet-400/25 bg-violet-500/10 hover:bg-violet-500/20 px-2 py-1 text-[11px] font-medium text-violet-200 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors ${focusRing}`}
              >
                <Users className="w-3 h-3 text-violet-300 shrink-0" aria-hidden="true" />
                <span>Comité</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPendingConfirm(null);
                  setMissingThesis(false);
                  void send("quiz");
                }}
                className={`inline-flex items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/10 hover:bg-sky-500/20 px-2 py-1 text-[11px] font-medium text-sky-200 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors ${focusRing}`}
              >
                <HelpCircle className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
                <span>Test</span>
              </button>
            </div>
          )}

          {stale && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/20 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200"
            >
              <span>Datos actualizados en la web. Genera nueva lectura para sincronizar.</span>
              {onRefreshData && (
                <button
                  type="button"
                  onClick={onRefreshData}
                  className={`underline text-amber-100 hover:text-white rounded ${focusRing}`}
                >
                  Actualizar
                </button>
              )}
            </div>
          )}

          {readOnly && (
            <p role="status" className="text-[11px] text-amber-200">
              Sesión en modo lectura. Pulsa ↻ para iniciar una nueva lectura.
            </p>
          )}
          {(notice || last?.persistenceNotice) && (
            <p role="status" className="text-[11px] text-amber-200">
              {notice || last?.persistenceNotice}
            </p>
          )}
        </header>

        <div
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-5"
          aria-label="Conversación de análisis"
        >
          {responses.map((response, index) => {
            const action = response.turn.action;
            const visibleSections = response.turn.answer.sections.filter(
              (s) => s.key !== "limites" && s.items.length > 0,
            );
            const limitsSection = response.turn.answer.sections.find(
              (s) => s.key === "limites" && s.items.length > 0,
            );
            const isQuizTurn = action === "quiz";
            const quizQuestions = isQuizTurn
              ? response.turn.answer.sections.find((s) => s.key === "preguntas")?.items || []
              : [];
            const quizAlreadyGraded =
              isQuizTurn &&
              responses.slice(index + 1).some((next) => next.turn.action === "grade_quiz");

            const turnTitle =
              action === "review"
                ? "Contraste de tu tesis guardada"
                : action === "analyze"
                  ? "Informe de la empresa"
                  : action === "debate"
                    ? "Debate adversarial · Bull vs. Bear"
                    : action === "committee"
                      ? "Comité de inversión · 3 estilos"
                      : action === "quiz"
                        ? "Ponme a prueba · 3 preguntas"
                        : action === "grade_quiz"
                          ? "Corrección de tus respuestas"
                          : "Respuesta de IA";

            return (
              <article
                key={`${response.turn.createdAt}:${index}`}
                className="space-y-4 border-b border-white/[0.06] pb-5 last:border-b-0"
              >
                {response.turn.question && (
                  <div className="flex justify-end">
                    <div className="max-w-[88%] rounded-2xl rounded-br-sm border border-violet-400/25 bg-violet-500/15 px-3.5 py-2.5 text-xs whitespace-pre-wrap break-words text-zinc-100">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-violet-300 mb-1">
                        Tú
                      </span>
                      {response.turn.question}
                    </div>
                  </div>
                )}

                {action === "grade_quiz" && response.turn.quizSubmission && (
                  <details className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[11px] text-zinc-400">
                    <summary className={`cursor-pointer hover:text-zinc-200 rounded w-fit ${focusRing}`}>
                      Ver tus respuestas enviadas ({response.turn.quizSubmission.questions.length})
                    </summary>
                    <ol className="mt-2.5 space-y-2">
                      {response.turn.quizSubmission.questions.map((q, qIdx) => (
                        <li key={qIdx} className="space-y-0.5">
                          <p className="text-zinc-300 font-medium">
                            <span className="font-mono text-sky-300 mr-1">{qIdx + 1}.</span>
                            {q}
                          </p>
                          <p className="text-zinc-400 whitespace-pre-wrap break-words pl-4">
                            {response.turn.quizSubmission?.answers[qIdx] || "Sin respuesta."}
                          </p>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}

                {action === "chat" ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-300">
                      <Sparkles aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                      <span>Analista IA</span>
                    </div>

                    <div className="rounded-2xl rounded-bl-sm border border-white/[0.08] bg-[#0e131f]/80 p-3.5 space-y-3.5">
                      <Statement
                        statement={response.turn.answer.summary}
                        facts={response.snapshot.facts}
                      />
                      {visibleSections.map((section) => (
                        <div
                          key={section.key}
                          className="space-y-3 pt-3 border-t border-white/[0.06]"
                        >
                          {section.key !== "respuesta" && (
                            <h3 className="text-[11px] font-semibold text-amber-300">
                              {headings[section.key]}
                            </h3>
                          )}
                          {section.items.map((item, i) => (
                            <Statement key={i} statement={item} facts={response.snapshot.facts} />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 text-[11px] font-medium text-sky-300">
                      <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                      <span>{turnTitle}</span>
                    </div>

                    <div className="rounded-lg border border-white/[0.07] bg-[#0e131f]/60 p-3.5">
                      <Statement
                        statement={response.turn.answer.summary}
                        facts={response.snapshot.facts}
                        hideEvidence={isQuizTurn}
                      />
                    </div>

                    {isQuizTurn && quizQuestions.length > 0 ? (
                      <QuizForm
                        questions={quizQuestions}
                        disabled={busy || readOnly}
                        alreadyGraded={quizAlreadyGraded}
                        focusRing={focusRing}
                        onSubmit={(submission) => {
                          setPendingConfirm(null);
                          setMissingThesis(false);
                          void send("grade_quiz", undefined, submission);
                        }}
                      />
                    ) : (
                      visibleSections.map((section) => {
                        const accent = sectionAccent[section.key];
                        return (
                          <section
                            key={section.key}
                            className={`space-y-2.5 pl-3 border-l-2 ${accent?.border || "border-white/[0.12]"}`}
                          >
                            <h3 className={`text-xs font-semibold ${accent?.title || "text-zinc-200"}`}>
                              {headings[section.key]}
                            </h3>
                            <div className="space-y-3.5">
                              {section.items.map((item, i) => (
                                <Statement key={i} statement={item} facts={response.snapshot.facts} />
                              ))}
                            </div>
                          </section>
                        );
                      })
                    )}
                  </>
                )}

                {response.turn.webSources && response.turn.webSources.length > 0 && (
                  <div className="pt-1.5 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-300/90">
                      <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
                      Fuentes web:
                    </span>
                    {response.turn.webSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={src.title}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/[0.08] px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/20 transition-colors max-w-[160px]"
                      >
                        <span className="truncate">{src.domain}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}

                {limitsSection && (
                  <details className="text-[11px] text-zinc-400 pt-1">
                    <summary className={`cursor-pointer hover:text-zinc-200 rounded w-fit ${focusRing}`}>
                      {headings.limites} ({limitsSection.items.length})
                    </summary>
                    <div className="mt-2.5 space-y-3 pl-3 border-l border-white/[0.08]">
                      {limitsSection.items.map((item, i) => (
                        <Statement key={i} statement={item} facts={response.snapshot.facts} />
                      ))}
                    </div>
                  </details>
                )}
              </article>
            );
          })}

          {/* Burbuja optimista inmediata mientras la IA genera la respuesta */}
          {pendingQuestion && (
            <div className="flex justify-end">
              <div className="max-w-[88%] rounded-2xl rounded-br-sm border border-violet-400/25 bg-violet-500/15 px-3.5 py-2.5 text-xs whitespace-pre-wrap break-words text-zinc-100">
                <span className="block text-[10px] font-mono uppercase tracking-wider text-violet-300 mb-1">
                  Tú
                </span>
                {pendingQuestion}
              </div>
            </div>
          )}

          {/* Si la última pregunta falló, mantenerla visible para no perder el contexto */}
          {!pendingQuestion && lastFailedQuestion && error && (
            <div className="flex justify-end">
              <div className="max-w-[88%] rounded-2xl rounded-br-sm border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs whitespace-pre-wrap break-words text-zinc-100">
                <span className="block text-[10px] font-mono uppercase tracking-wider text-amber-300 mb-1">
                  Tú · sin respuesta
                </span>
                {lastFailedQuestion}
              </div>
            </div>
          )}

          {busy && !responses.length && (
            <div role="status" className="space-y-3">
              <p className="text-xs text-violet-200">
                Consultando datos y preparando la segunda lectura…
              </p>
              <AnalystReadingSkeleton />
            </div>
          )}

          {busy && responses.length > 0 && (
            <div role="status" className="flex gap-2 items-center text-xs text-violet-200 py-1">
              <Loader2
                className="h-4 w-4 animate-spin motion-reduce:animate-none shrink-0"
                aria-hidden="true"
              />
              <span>
                {pending === "review"
                  ? "Contrastando tu tesis con la evidencia…"
                  : pending === "debate"
                    ? "Preparando debate Bull vs. Bear con fundamentales y técnico…"
                    : pending === "committee"
                      ? "Evaluando con el comité de 3 estilos…"
                      : pending === "quiz"
                        ? "Preparando 3 preguntas clave sobre estas cuentas…"
                        : pending === "grade_quiz"
                          ? "Corrigiendo tus respuestas frente a los datos…"
                          : pending === "chat"
                            ? webSearchMode === "off"
                              ? "Analizando fundamentales y noticias…"
                              : "Buscando noticias y analizando…"
                            : "Consultando datos, noticias y macro…"}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-2"
            >
              <p>{error}</p>
              <div className="flex flex-wrap items-center gap-3">
                {missingThesis && onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigateTab("thesis");
                    }}
                    className={`rounded-lg border border-sky-400/30 bg-sky-400/15 px-3 py-1.5 text-xs font-medium text-sky-100 hover:bg-sky-400/25 transition-colors ${focusRing}`}
                  >
                    Ir a Mi tesis
                  </button>
                )}
                {!last && !busy && (
                  <button
                    type="button"
                    onClick={() => void send("analyze")}
                    className={`underline text-amber-100 hover:text-white rounded ${focusRing}`}
                  >
                    Reintentar análisis
                  </button>
                )}
                {last && !busy && lastFailedQuestion && !readOnly && (
                  <button
                    type="button"
                    onClick={() => void send("chat", undefined, undefined, lastFailedQuestion)}
                    className={`rounded-lg border border-amber-300/35 bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-amber-400/25 transition-colors ${focusRing}`}
                  >
                    Reintentar pregunta
                  </button>
                )}
              </div>
            </div>
          )}

          {last && (
            <details className="text-[11px] text-zinc-400 pt-2 border-t border-white/[0.06]">
              <summary className="cursor-pointer hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/60 rounded w-fit">
                Datos, privacidad y límites
              </summary>
              <div className="mt-2.5 space-y-2 leading-relaxed">
                <p>
                  Cuentas consultadas:{" "}
                  <span className="font-mono tabular-nums text-zinc-300">
                    {last.snapshot.retrievedAt
                      ? formatShortDateEs(last.snapshot.retrievedAt)
                      : "Fecha no disponible"}
                  </span>
                  . Lectura generada:{" "}
                  <span className="font-mono tabular-nums text-zinc-300">
                    {formatShortDateEs(last.turn.createdAt)}
                  </span>
                  . Modelo: <span className="font-mono text-zinc-300">{last.model}</span>.
                </p>
                <p>
                  Las cifras de las referencias proceden del servidor; la IA redacta las
                  interpretaciones combinando fundamentales, titulares RSS recientes y contexto
                  macro. En el chat puede consultar Google Search en tiempo real (modo Auto o Web
                  activo). Puede equivocarse y no accede a tus posiciones.
                </p>
                <p>
                  La conversación se guarda por acción y período en este navegador, hasta que la
                  borres o se supere el límite de las treinta conversaciones más recientes. El
                  servidor conserva una copia durante treinta días desde la última respuesta para
                  poder continuar incluso tras un reinicio. Borrar la conversación elimina ambas
                  copias, no tus notas de «Mi tesis».
                </p>
                <p>
                  Usa una instantánea fija y los últimos cuatro intercambios como contexto.
                  Recuperar lo ya escrito no llama a Gemini. Cada pregunta nueva sí consume una
                  consulta. Los datos financieros y tus preguntas se envían a Gemini; tu tesis solo
                  al autorizar su contraste. El tratamiento del proveedor depende de tu cuenta y sus
                  condiciones.
                </p>
                <p>
                  Sin versiones históricas de la tesis y datos de entonces no se puede evaluar
                  retrospectivamente su acierto. No es una recomendación de compra o venta.
                </p>
              </div>
            </details>
          )}
          <div ref={end} />
        </div>

        <footer className="shrink-0 border-t border-white/[0.07] bg-[#0b101b] px-3 pt-2 pb-[max(14px,env(safe-area-inset-bottom))] space-y-1.5">
          {pendingConfirm && (
            <div
              role="alertdialog"
              aria-label="Confirmar acción"
              className="rounded-lg border border-violet-400/25 bg-violet-500/10 p-3 space-y-2.5 text-xs"
            >
              <p className="text-zinc-100 leading-relaxed">
                {pendingConfirm.kind === "review" && (
                  <>
                    ¿Enviar la última tesis guardada de{" "}
                    <span className="font-mono text-sky-300">{ticker}</span> a Gemini para
                    contrastarla críticamente? Los cambios sin guardar no se incluyen y la tesis
                    formará parte de esta conversación hasta iniciar una nueva lectura.
                  </>
                )}
                {pendingConfirm.kind === "restart" &&
                  "¿Iniciar una nueva lectura independiente? Se descartará esta conversación y se dejará de incluir tu tesis."}
                {pendingConfirm.kind === "delete" && (
                  <>
                    ¿Borrar la conversación de{" "}
                    <span className="font-mono text-sky-300">{ticker}</span> ({periodLabels[period]}
                    ) de este navegador y del servidor? Tu tesis guardada no se borrará.
                  </>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executeConfirmedAction()}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                    pendingConfirm.kind === "delete"
                      ? "border-rose-400/35 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30"
                      : "border-violet-400/35 bg-violet-400/20 text-violet-100 hover:bg-violet-400/30"
                  } ${focusRing}`}
                >
                  {pendingConfirm.kind === "review"
                    ? "Autorizar contraste"
                    : pendingConfirm.kind === "restart"
                      ? "Iniciar nueva lectura"
                      : "Confirmar borrado"}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className={`rounded-lg border border-white/[0.1] px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/[0.05] transition-colors ${focusRing}`}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitChat();
            }}
            className="flex gap-1.5 items-end"
          >
            <button
              type="button"
              onClick={cycleWebSearchMode}
              disabled={!last || busy || readOnly}
              aria-label={`Búsqueda web en tiempo real: ${webSearchMode === "auto" ? "automática" : webSearchMode === "on" ? "activada" : "desactivada"}`}
              title={
                webSearchMode === "auto"
                  ? "Web: Auto (busca en Google cuando preguntas por noticias o actualidad)"
                  : webSearchMode === "on"
                    ? "Web: ON (siempre busca en Google en tiempo real)"
                    : "Web: OFF (solo fundamentales, RSS y Macro)"
              }
              className={`h-[38px] px-2 shrink-0 inline-flex items-center gap-1 rounded-xl border text-[10.5px] font-mono transition-colors disabled:opacity-35 ${
                webSearchMode === "on"
                  ? "border-sky-400/40 bg-sky-500/20 text-sky-200 font-semibold"
                  : webSearchMode === "auto"
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    : "border-white/[0.1] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
              } ${focusRing}`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {webSearchMode === "auto" ? "Auto" : webSearchMode === "on" ? "Web" : "Off"}
              </span>
            </button>
            <label className="sr-only" htmlFor={`${titleId}-question`}>
              Pregunta sobre esta empresa
            </label>
            <textarea
              id={`${titleId}-question`}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitChat();
                }
              }}
              rows={1}
              maxLength={3000}
              placeholder={`Pregunta sobre ${ticker} o noticias…`}
              disabled={!last || busy || readOnly}
              className={`flex-1 min-w-0 min-h-[38px] max-h-28 resize-none rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-500 disabled:opacity-40 ${focusRing}`}
            />
            <button
              type="submit"
              disabled={!last || busy || readOnly || !question.trim()}
              aria-label="Enviar pregunta a la IA"
              className={`w-9 h-9 shrink-0 grid place-items-center rounded-xl bg-violet-400/15 border border-violet-300/25 text-violet-100 hover:bg-violet-400/25 disabled:opacity-30 transition-colors ${focusRing}`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <p className="text-[10px] text-zinc-500 text-center">
            IA basada en datos verificados · Comprueba las conclusiones importantes
          </p>
        </footer>
      </div>
    </dialog>
  );
});

export default FundamentalAnalyst;
