"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Sparkles,
  X,
  Trash2,
  Send,
  Globe,
  ExternalLink,
  Loader2,
  AlertCircle,
} from "lucide-react";
import type { BrokerFilter, DashboardData } from "@/types/trading212";
import { cleanTicker } from "@/lib/utils";

type WebSearchMode = "auto" | "on" | "off";

interface WebSource {
  title: string;
  url: string;
  domain: string;
}

interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  webSearchUsed?: boolean;
  webSources?: WebSource[];
  contextBadges?: string[];
  model?: string;
}

interface GlobalAiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  currentBroker: BrokerFilter;
  dashboardData?: DashboardData | null;
}

const STORAGE_KEY = "myinvest-global-copilot-v1";

const QUICK_PROMPTS = [
  "¿Cómo han ido mis inversiones este mes y desde el inicio?",
  "Analiza el riesgo y la concentración de mi cartera actual",
  "¿Qué oportunidades del Radar encajan mejor con mi cartera?",
  "Resumen del mercado hoy y qué debería vigilar",
];

function renderInlineMarkdown(line: string) {
  // Split by **bold**, *italic*, and `code` safely using React nodes (zero dangerouslySetInnerHTML)
  const parts = line.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-zinc-300">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-white/[0.07] font-mono text-[11px] text-sky-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function FormattedAnswer({ text }: { text: string }) {
  const rawLines = text.split("\n");
  const nodes: React.ReactNode[] = [];
  let bulletBuffer: string[] = [];

  const flushBullets = (keyPrefix: string) => {
    if (bulletBuffer.length === 0) return;
    nodes.push(
      <ul
        key={`ul-${keyPrefix}`}
        className="space-y-1 pl-4 list-disc marker:text-violet-400/75"
      >
        {bulletBuffer.map((item, idx) => (
          <li key={idx} className="break-words">
            {renderInlineMarkdown(item)}
          </li>
        ))}
      </ul>
    );
    bulletBuffer = [];
  };

  rawLines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushBullets(`gap-${idx}`);
      return;
    }

    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushBullets(`h-${idx}`);
      nodes.push(
        <h4
          key={`h-${idx}`}
          className="text-[12px] font-semibold text-zinc-100 tracking-tight pt-1 first:pt-0"
        >
          {renderInlineMarkdown(headingMatch[1].replace(/\*\*/g, ""))}
        </h4>
      );
      return;
    }

    const bulletMatch = line.match(/^[-•*]\s+(.+)$/);
    if (bulletMatch) {
      bulletBuffer.push(bulletMatch[1].trim());
      return;
    }

    flushBullets(`p-${idx}`);
    nodes.push(
      <p key={`p-${idx}`} className="break-words">
        {renderInlineMarkdown(line)}
      </p>
    );
  });

  flushBullets("end");

  return <div className="space-y-1.5 text-xs leading-relaxed text-zinc-200">{nodes}</div>;
}

export default function GlobalAiCopilotDrawer({
  open,
  onClose,
  currentBroker,
  dashboardData,
}: GlobalAiCopilotDrawerProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [webSearchMode, setWebSearchMode] = useState<WebSearchMode>("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  // Hydrate persisted chat history on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setMessages(parsed.slice(-20));
        }
      }
    } catch {
      // ignore
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-20)));
    } catch {
      // ignore
    }
  }, [messages, hydrated]);

  // Body scroll lock + Escape key
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, busy, error, open]);

  const cycleWebMode = () => {
    setWebSearchMode((prev) => (prev === "auto" ? "on" : prev === "on" ? "off" : "auto"));
  };

  const buildPortfolioPayload = () => {
    if (!dashboardData) return null;
    const acc = dashboardData.accountSummary;
    const met = dashboardData.metrics;
    const totalVal = acc?.totalValue || 0;
    return {
      broker: currentBroker,
      isDemoData: dashboardData.isDemoData,
      lastUpdated: dashboardData.lastUpdated,
      summary: {
        totalValue: acc?.totalValue,
        totalInvested: acc?.totalInvested,
        freeCash: acc?.freeCash,
        realProfit: acc?.realProfit,
        realProfitPct: acc?.realProfitPct,
        unrealizedProfit: acc?.unrealizedProfit,
        dailyChange: acc?.dailyChange?.amount ?? undefined,
        dailyChangePct: acc?.dailyChange?.pct ?? undefined,
        twrPct: met?.twr ?? undefined,
        vsSp500Pct: met?.sp500Comparison ?? undefined,
        maxDrawdownPct: met?.maxDrawdown ?? undefined,
        diversificationLabel: met?.diversification?.label ?? undefined,
        maxConcentrationTicker: met?.maxConcentration?.ticker ?? undefined,
        maxConcentrationPct: met?.maxConcentration?.weightPct ?? undefined,
      },
      positions: (dashboardData.positions || []).slice(0, 40).map((p) => {
        const currentValue = p.currentValue ?? p.quantity * p.currentPrice;
        const totalCost = p.totalCost ?? p.quantity * p.averagePrice;
        const ppl = p.ppl ?? currentValue - totalCost;
        const pplPct = totalCost > 0 ? (ppl / totalCost) * 100 : 0;
        const weight = totalVal > 0 ? (currentValue / totalVal) * 100 : 0;
        return {
          ticker: cleanTicker(p.ticker).toUpperCase(),
          name: p.name || cleanTicker(p.ticker),
          quantity: p.quantity,
          averagePrice: p.averagePrice,
          currentPrice: p.currentPrice,
          currentValue,
          ppl,
          pplPct,
          weight,
          broker: p.broker || currentBroker,
        };
      }),
    };
  };

  const sendQuestion = async (overrideText?: string) => {
    const q = (overrideText ?? input).trim();
    if (!q || busy) return;

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: q,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInput("");
    setError("");
    setBusy(true);

    try {
      const res = await fetch("/api/ai/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          webSearchMode,
          history: messages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          portfolioSnapshot: buildPortfolioPayload(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "No se pudo obtener respuesta del Copiloto IA.");
      }

      const aiMsg: CopilotMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: json.answer,
        createdAt: new Date().toISOString(),
        webSearchUsed: Boolean(json.webSearchUsed),
        webSources: Array.isArray(json.webSources) ? json.webSources : [],
        contextBadges: Array.isArray(json.contextBadges) ? json.contextBadges : [],
        model: json.model,
      };
      setMessages((prev) => [...prev, aiMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de conexión con la IA.");
    } finally {
      setBusy(false);
    }
  };

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Copiloto IA de MyInvest"
      className="fixed inset-0 z-[120] h-[100dvh] flex justify-end bg-black/70 backdrop-blur-sm pt-[max(12px,env(safe-area-inset-top))] sm:pt-0"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-[440px] h-full flex flex-col rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-white/[0.1] bg-[#0b101b] shadow-2xl overflow-hidden font-sans">
        {/* Cabecera */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/[0.07] bg-[#080b11]/90">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-violet-500/15 border border-violet-400/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-semibold text-white leading-tight truncate">
                Copiloto MyInvest
              </h2>
              <p className="text-[10px] font-mono text-zinc-400 truncate">
                Cartera · Histórico · Macro · Radar
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setError("");
                }}
                disabled={busy}
                title="Limpiar conversación"
                aria-label="Limpiar conversación"
                className="h-7 w-7 rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-rose-300 flex items-center justify-center transition-colors disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Copiloto IA"
              className="h-7 w-7 rounded-lg border border-white/[0.08] bg-white/[0.03] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Cuerpo de mensajes */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3 space-y-3">
          {messages.length === 0 && (
            <div className="space-y-3 py-2">
              <div className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-3 space-y-1">
                <p className="text-xs font-medium text-zinc-100">
                  Pregúntame sobre tus inversiones o el mercado
                </p>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Pregúntame cualquier duda de bolsa, empresas o estrategia, o sobre tu cartera (
                  {dashboardData?.positions?.length ?? 0} posiciones), histórico, Macro y Radar.
                </p>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                  Sugerencias rápidas
                </span>
                <div className="grid grid-cols-1 gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendQuestion(prompt)}
                      disabled={busy}
                      className="text-left rounded-lg border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.05] hover:border-violet-400/30 px-3 py-2 text-xs text-zinc-200 transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) =>
            msg.role === "user" ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[86%] rounded-2xl rounded-br-sm border border-violet-400/25 bg-violet-500/15 px-3 py-2 text-xs text-zinc-100 whitespace-pre-wrap break-words">
                  {msg.text}
                </div>
              </div>
            ) : (
              <div
                key={msg.id}
                className="rounded-xl border border-white/[0.07] bg-[#0e131f]/80 p-3 space-y-2.5"
              >
                <FormattedAnswer text={msg.text} />

                {msg.webSources && msg.webSources.length > 0 && (
                  <div className="pt-1.5 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-sky-300/90">
                      <Globe className="w-3 h-3 shrink-0" aria-hidden="true" />
                      Fuentes web:
                    </span>
                    {msg.webSources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={src.title}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-400/25 bg-sky-500/[0.08] px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/20 transition-colors max-w-[150px]"
                      >
                        <span className="truncate">{src.domain}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}

                {msg.contextBadges && msg.contextBadges.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    {msg.contextBadges.map((b) => (
                      <span
                        key={b}
                        className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-white/[0.03] border border-white/[0.06] text-zinc-500"
                      >
                        {b}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          )}

          {busy && (
            <div role="status" className="flex items-center gap-2 text-xs text-violet-200 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>
                {webSearchMode === "off"
                  ? "Analizando tu cartera y datos locales…"
                  : "Consultando tu cartera, radar y mercado…"}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-amber-400/25 bg-amber-500/10 p-2.5 text-xs text-amber-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Footer input */}
        <footer className="shrink-0 border-t border-white/[0.07] bg-[#080b11] px-3 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] space-y-1.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion();
            }}
            className="flex items-end gap-1.5"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuestion();
                }
              }}
              rows={1}
              maxLength={3000}
              placeholder="Pregunta sobre tus inversiones o mercado…"
              disabled={busy}
              className="flex-1 min-w-0 min-h-[38px] max-h-28 resize-none rounded-xl border border-white/[0.1] bg-white/[0.03] px-3 py-2 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-400/50 disabled:opacity-40"
            />

            <button
              type="button"
              onClick={cycleWebMode}
              disabled={busy}
              aria-label={`Búsqueda web: ${webSearchMode === "auto" ? "automática" : webSearchMode === "on" ? "activada" : "desactivada"}`}
              title={
                webSearchMode === "auto"
                  ? "Web: Auto (consulta Google si preguntas por actualidad o valores externos)"
                  : webSearchMode === "on"
                    ? "Web: ON (siempre busca en Google)"
                    : "Web: OFF (solo datos de tu cartera, Macro y Radar)"
              }
              className={`h-[38px] px-2 shrink-0 inline-flex items-center gap-1 rounded-xl border text-[10.5px] font-mono transition-colors disabled:opacity-35 ${
                webSearchMode === "on"
                  ? "border-sky-400/40 bg-sky-500/20 text-sky-200 font-semibold"
                  : webSearchMode === "auto"
                    ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    : "border-white/[0.1] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {webSearchMode === "auto" ? "Auto" : webSearchMode === "on" ? "Web" : "Off"}
              </span>
            </button>

            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Enviar pregunta al Copiloto IA"
              className="w-9 h-9 shrink-0 grid place-items-center rounded-xl bg-violet-400/15 border border-violet-300/25 text-violet-100 hover:bg-violet-400/25 disabled:opacity-30 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <p className="text-[10px] text-zinc-500 text-center">
            IA sobre tus datos verificados · No es asesoramiento financiero
          </p>
        </footer>
      </div>
    </div>,
    document.body
  );
}
