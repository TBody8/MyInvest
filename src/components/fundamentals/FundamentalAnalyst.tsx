"use client";

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, RefreshCw, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import type { FundamentalPeriodType } from "@/types/fundamentals";
import type { AnalysisAction, AnalysisStatement, Evidence, SavedThesis, SectionKey } from "@/types/fundamentalAnalysis";
import {
  conversationKey, deleteConversation, EMPTY_CONVERSATION, getConversation, hydrateConversation,
  sendConversation, setConversationError, setConversationQuestion, subscribeConversation,
} from "@/lib/fundamentalConversationClient";

export type FundamentalAnalystHandle = { open: () => void };
type Props = {
  ticker: string;
  period: FundamentalPeriodType;
  dataRetrievedAt?: string;
  dataVersion?: string;
  onRefreshData?: () => void;
  onStateChange: (state: { open: boolean; busy: boolean }) => void;
};
const headings: Record<SectionKey, string> = {
  fortalezas: "Qué respalda la lectura", riesgos: "Riesgos y tensiones", comprobar: "Qué comprobar",
  limites: "Límites del análisis", respaldado: "Partes respaldadas", sin_demostrar: "Supuestos sin demostrar",
  contradicciones: "Contradicciones", omisiones: "Qué falta considerar", mejoras: "Cómo fortalecer tu tesis", respuesta: "Respuesta",
};
const periodLabels = { annual: "Anual", quarterly: "Trimestral", ttm: "TTM" };
const origins: Record<Evidence["origin"], string> = { published: "Publicado", calculated: "Cálculo", provider: "Proveedor", coverage: "Cobertura", personal: "Nota personal" };

function Statement({ statement, facts }: { statement: AnalysisStatement; facts: Evidence[] }) {
  const evidence = statement.evidenceIds.map(id => facts.find(f => f.id === id)).filter((f): f is Evidence => !!f);
  return <div className="space-y-1.5">
    <p className="text-xs leading-relaxed text-zinc-200 whitespace-pre-wrap break-words">
      {statement.kind === "hypothesis" && <span className="text-amber-300">Hipótesis · </span>}
      {statement.kind === "limitation" && <span className="text-zinc-400">Límite · </span>}
      {statement.text}
    </p>
    <details className="text-[10px] text-zinc-500">
      <summary className="cursor-pointer hover:text-violet-200">Ver evidencia ({evidence.length})</summary>
      <ul className="mt-2 space-y-2">{evidence.map(f => <li key={f.id} className="rounded-lg border border-white/5 bg-black/15 p-2 break-words">
        <span className="text-zinc-400">{f.label}{f.period ? ` · ${f.period}` : ""}</span>
        <span className="block mt-0.5 text-zinc-200">{f.value == null ? "No disponible" : typeof f.value === "number"
          ? `${f.value.toLocaleString("es-ES", { maximumFractionDigits: 2 })} ${f.unit}` : f.value}</span>
        <span className="block mt-0.5">{origins[f.origin]} · <code>{f.id}</code></span>
      </li>)}</ul>
    </details>
  </div>;
}

function readSavedThesis(ticker: string): SavedThesis {
  const raw = localStorage.getItem(`investment-thesis-v1:${ticker}`);
  if (!raw) throw new Error("Primero guarda una tesis en «Mi tesis».");
  const parsed = JSON.parse(raw) as SavedThesis;
  const keys = ["reason", "advantage", "watch", "invalidate"] as const;
  if (!parsed.notes || typeof parsed.updatedAt !== "string" || !Number.isFinite(Date.parse(parsed.updatedAt)) ||
    !keys.every(key => typeof parsed.notes[key] === "string" && parsed.notes[key].length <= 4000)
    || !keys.some(key => parsed.notes[key].trim()))
    throw new Error("La tesis guardada está vacía o no tiene un formato válido.");
  return { updatedAt: parsed.updatedAt, notes: {
    reason: parsed.notes.reason, advantage: parsed.notes.advantage, watch: parsed.notes.watch, invalidate: parsed.notes.invalidate,
  } };
}

const FundamentalAnalyst = forwardRef<FundamentalAnalystHandle, Props>(function FundamentalAnalyst(
  { ticker, period, dataVersion, onRefreshData, onStateChange }, ref,
) {
  const [open, setOpen] = useState(false);
  const key = conversationKey(ticker, period);
  const subscribe = useCallback((listener: () => void) => subscribeConversation(key, listener), [key]);
  const read = useCallback(() => getConversation(key), [key]);
  const { responses, question, error, notice, busy, pending, readOnly } = useSyncExternalStore(subscribe, read, () => EMPTY_CONVERSATION);
  const setQuestion = (value: string) => setConversationQuestion(key, value);
  const setError = (value: string) => setConversationError(key, value);
  const dialog = useRef<HTMLDialogElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const refreshData = useRef(onRefreshData);
  refreshData.current = onRefreshData;
  const titleId = useId();
  const last = responses.at(-1);
  const stale = !!last?.snapshot.coreVersion && !!dataVersion && last.snapshot.coreVersion !== dataVersion;

  useEffect(() => {
    hydrateConversation(ticker, period);
  }, [ticker, period]);
  const sessionId = last?.sessionId;
  useEffect(() => { if (sessionId) refreshData.current?.(); }, [sessionId]);
  useEffect(() => { onStateChange({ open, busy }); }, [open, busy, onStateChange]);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  useEffect(() => { if (open) end.current?.scrollIntoView({ block: "nearest" }); }, [responses, busy, open]);

  async function send(action: AnalysisAction, thesis?: SavedThesis) {
    await sendConversation(ticker, period, action, thesis);
  }
  useImperativeHandle(ref, () => ({
    open() {
      setOpen(true);
      const state = hydrateConversation(ticker, period);
      if (!state.responses.length && !state.busy && !state.interrupted) void send("analyze");
    },
  }));
  function reviewThesis() {
    try {
      const thesis = readSavedThesis(ticker);
      if (!window.confirm(`¿Enviar la última tesis guardada de ${ticker} a Gemini para contrastarla críticamente? Los cambios sin guardar no se incluyen. La tesis formará parte de esta conversación hasta iniciar una nueva lectura.`)) return;
      void send("review", thesis);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo leer tu tesis guardada."); }
  }
  async function restart() {
    if (getConversation(key).busy) return;
    const current = getConversation(key).responses.at(-1);
    if (current && !window.confirm("¿Iniciar una nueva lectura independiente? Se descartará esta conversación y se dejará de incluir tu tesis.")) return;
    if (!(await deleteConversation(ticker, period))) return;
    await send("analyze");
  }
  async function remove() {
    if (!window.confirm(`¿Borrar la conversación de ${ticker} (${periodLabels[period]}) de este navegador y del servidor? Tu tesis guardada no se borrará.`)) return;
    await deleteConversation(ticker, period);
  }

  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={() => setOpen(false)} onClose={() => setOpen(false)}
    className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full sm:w-[560px] max-w-full border-l border-white/10 bg-[#0b101b] text-zinc-100 p-0 backdrop:bg-black/60">
    <div className="flex flex-col h-full min-h-0">
      <header className="shrink-0 border-b border-white/10 px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <h2 id={titleId} className="flex items-center gap-2 text-sm font-semibold"><Sparkles aria-hidden="true" className="w-4 h-4 text-violet-300" />Segunda lectura · {ticker}</h2>
          <button onClick={() => setOpen(false)} aria-label="Cerrar análisis de IA" className="grid place-items-center w-9 h-9 rounded-lg text-zinc-400 hover:bg-white/5"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex items-center justify-between gap-3 text-[11px] text-zinc-400">
          <span>{periodLabels[period]} · {last?.thesisIncluded ? "Incluye tesis autorizada" : "Lectura independiente, sin tesis"}</span>
          <div className="flex gap-3">
            {last && <button disabled={busy} onClick={() => void remove()} className="text-zinc-400 hover:text-zinc-200 disabled:opacity-40">Borrar conversación</button>}
            <button disabled={busy} onClick={() => void restart()} className="flex items-center gap-1 text-violet-200 disabled:opacity-40"><RefreshCw className="w-3 h-3" />Nueva lectura</button>
          </div>
        </div>
        {stale && <p role="status" className="text-[11px] text-amber-200">Los datos financieros de la web han cambiado respecto a esta lectura. Genera una nueva lectura para sincronizarlos.</p>}
        {last && <p className="text-[10px] text-zinc-500">Conversación guardada para esta acción y período. Abrirla de nuevo no consulta a la IA.</p>}
        {readOnly && <p role="status" className="text-[11px] text-amber-200">Conversación guardada en modo lectura: la sesión ya no admite nuevas consultas. No se recalculará sin que pulses «Nueva lectura».</p>}
        {(notice || last?.persistenceNotice) && <p role="status" className="text-[11px] text-amber-200">{notice || last?.persistenceNotice}</p>}
      </header>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-5" aria-label="Conversación de análisis">
        {responses.map((response, index) => <article key={`${response.turn.createdAt}:${index}`} className="space-y-3 border-b border-white/5 pb-4">
          {response.turn.question && <p className="ml-6 rounded-xl border border-violet-400/15 bg-violet-400/5 p-3 text-xs whitespace-pre-wrap break-words"><span className="block text-[10px] text-violet-300 mb-1">Tu pregunta</span>{response.turn.question}</p>}
          <div className="flex items-center gap-2 text-[10px] text-violet-300"><ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" />{response.turn.action === "review" ? "Contraste crítico de tu tesis guardada" : response.turn.action === "analyze" ? "Lectura de las cuentas" : "Respuesta de IA"}</div>
          <Statement statement={response.turn.answer.summary} facts={response.snapshot.facts} />
          {response.turn.answer.sections.filter(section => section.items.length).map(section => <section key={section.key} className="space-y-2">
            <h3 className="text-xs font-semibold text-zinc-300">{response.turn.action === "review" ? ({
              respaldado: "Lo que sostienes con evidencia", sin_demostrar: "Lo que aún estás suponiendo",
              contradicciones: "Lo que necesitas corregir", omisiones: "Lo que te falta considerar",
              mejoras: "Cómo puedes mejorar tu tesis", limites: "Lo que no puedo juzgar de tu tesis",
            } as Partial<Record<SectionKey, string>>)[section.key] || headings[section.key] : headings[section.key]}</h3>
            <div className="space-y-3">{section.items.map((item, i) => <Statement key={i} statement={item} facts={response.snapshot.facts} />)}</div>
          </section>)}
        </article>)}
        {busy && <div role="status" className="flex gap-2 items-center text-xs text-violet-200"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          {pending === "review" ? "Contrastando tu tesis con la evidencia…" : pending === "chat" ? "Preparando respuesta…" : "Consultando datos y preparando la segunda lectura…"}</div>}
        {error && <div role="alert" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-200">
          {error}
          {!last && !busy && <button onClick={() => void send("analyze")} className="block mt-2 underline">Reintentar análisis</button>}
        </div>}
        {last && <details className="text-[10px] text-zinc-500">
          <summary className="cursor-pointer">Datos, privacidad y límites</summary>
          <div className="mt-2 space-y-2 leading-relaxed">
            <p>Cuentas consultadas: {last.snapshot.retrievedAt ? new Date(last.snapshot.retrievedAt).toLocaleString("es-ES") : "Fecha no disponible"}. Lectura generada: {new Date(last.turn.createdAt).toLocaleString("es-ES")}. Modelo: {last.model}.</p>
            <p>Las cifras de las referencias proceden del servidor; la IA redacta las interpretaciones. Se valida formato y existencia de referencias, no la verdad de todas sus conclusiones. Puede equivocarse. No tiene acceso a búsqueda web ni a tus posiciones.</p>
            <p>La conversación se guarda por acción y período en este navegador, hasta que la borres o se supere el límite de las treinta conversaciones más recientes. El servidor conserva una copia durante treinta días desde la última respuesta para poder continuar incluso tras un reinicio. Borrar la conversación elimina ambas copias, no tus notas de «Mi tesis».</p>
            <p>Usa una instantánea fija y los últimos cuatro intercambios como contexto. Recuperar lo ya escrito no llama a Gemini. Cada pregunta nueva sí consume una consulta. Los datos financieros y tus preguntas se envían a Gemini; tu tesis solo al autorizar su contraste. El tratamiento del proveedor depende de tu cuenta y sus condiciones.</p>
            <p>Sin versiones históricas de la tesis y datos de entonces no se puede evaluar retrospectivamente su acierto. No es una recomendación de compra o venta.</p>
          </div>
        </details>}
        <div ref={end} />
      </div>
      <footer className="shrink-0 border-t border-white/10 bg-[#0b101b] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] space-y-2">
        <button disabled={!last || busy || readOnly} onClick={reviewThesis} className="text-[11px] text-violet-200 disabled:opacity-40 hover:underline">Contrastar con mi tesis guardada…</button>
        <form onSubmit={e => { e.preventDefault(); if (question.trim() && last && !busy) void send("chat"); }} className="flex gap-2 items-end">
          <label className="sr-only" htmlFor={`${titleId}-question`}>Pregunta sobre esta empresa</label>
          <textarea id={`${titleId}-question`} value={question} onChange={e => setQuestion(e.target.value)} rows={2} maxLength={3000}
            placeholder="Pregunta sobre esta empresa…" disabled={!last || readOnly}
            className="flex-1 min-w-0 max-h-32 resize-y rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-violet-300/40 disabled:opacity-40" />
          <button type="submit" disabled={!last || busy || readOnly || !question.trim()} aria-label="Enviar pregunta a la IA" className="w-10 h-10 shrink-0 grid place-items-center rounded-full bg-violet-400/10 border border-violet-300/20 text-violet-200 disabled:opacity-30"><Send className="w-4 h-4" /></button>
        </form>
        <p className="text-[10px] text-zinc-600">IA con evidencia, no certeza. Comprueba las conclusiones importantes.</p>
      </footer>
    </div>
  </dialog>;
});
export default FundamentalAnalyst;
