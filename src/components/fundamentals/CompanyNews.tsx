"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { RotateCw, TrendingUp, TrendingDown, Minus, Activity } from "lucide-react";
import { StockIntelResponse } from "@/lib/ai4trade";
import { formatPriceEs, formatShortDateEs } from "@/lib/fundamentalFormat";

interface NewsData {
  source: string;
  retrievedAt: string;
  items: Array<{ title: string; url: string; publisher: string | null; publishedAt: string | null }>;
}

export default function CompanyNews({ ticker, currency = "USD" }: { ticker: string; currency?: string | null }) {
  const force = useRef(false);

  const { data, isPending, isFetching, error, refetch } = useQuery<NewsData>({
    queryKey: ["company-news", ticker],
    queryFn: async () => {
      const refresh = force.current;
      force.current = false;
      const res = await fetch(
        `/api/fundamentals/news?ticker=${encodeURIComponent(ticker)}${refresh ? "&force=true" : ""}`,
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Noticias no disponibles");
      return json;
    },
    staleTime: 15 * 60_000,
  });

  const { data: intel } = useQuery<StockIntelResponse>({
    queryKey: ["ai4trade-sentiment", ticker],
    queryFn: async () => {
      const res = await fetch(`/api/ai4trade/sentiment?ticker=${encodeURIComponent(ticker)}`);
      if (!res.ok) return { available: false, symbol: ticker };
      return res.json();
    },
    staleTime: 15 * 60_000,
  });

  const sentimentLabel = intel?.sentimentLabel || "Neutral";
  const sentimentBadge =
    sentimentLabel === "Bullish"
      ? {
          label: intel?.trendStatus || "Constructivo / Alcista",
          color: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
          icon: TrendingUp,
        }
      : sentimentLabel === "Bearish"
        ? {
            label: intel?.trendStatus || "Presión bajista",
            color: "bg-rose-500/10 text-rose-300 border-rose-500/25",
            icon: TrendingDown,
          }
        : {
            label: intel?.trendStatus || "Neutral",
            color: "bg-amber-500/10 text-amber-300 border-amber-500/25",
            icon: Minus,
          };

  const SentimentIcon = sentimentBadge.icon;
  const focusRing =
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:ring-offset-1 focus-visible:ring-offset-[#080b11]";

  return (
    <section className="space-y-4 font-sans" aria-label="Noticias de la empresa">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">
            <span className="font-mono tabular-nums text-sky-300">{ticker}</span> · Noticias y sentimiento
          </h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            Titulares asociados al símbolo de esta empresa. No constituyen recomendaciones de inversión.
          </p>
        </div>

        <button
          type="button"
          aria-label="Actualizar noticias"
          title="Actualizar noticias"
          disabled={isFetching}
          onClick={() => {
            force.current = true;
            void refetch();
          }}
          className={`w-9 h-9 shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.03] flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.06] disabled:opacity-40 transition-colors ${focusRing}`}
        >
          <RotateCw aria-hidden="true" className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Consenso cuantitativo y niveles técnicos */}
      {intel?.available && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 px-3 rounded-lg bg-white/[0.02] border border-white/[0.07] text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Activity aria-hidden="true" className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-zinc-400 text-[11px]">Consenso cuantitativo:</span>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${sentimentBadge.color}`}
            >
              <SentimentIcon aria-hidden="true" className="w-3 h-3" />
              {sentimentBadge.label}
            </span>
          </div>

          {intel.supportLevels && intel.supportLevels.length > 0 && (
            <div className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-2">
              <span>
                Soporte:{" "}
                <strong className="font-mono tabular-nums text-zinc-200 font-medium">
                  {formatPriceEs(intel.supportLevels[0], currency)}
                </strong>
              </span>
              {intel.resistanceLevels && intel.resistanceLevels.length > 0 && (
                <span>
                  · Resistencia:{" "}
                  <strong className="font-mono tabular-nums text-zinc-200 font-medium">
                    {formatPriceEs(intel.resistanceLevels[0], currency)}
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {isPending && (
        <p className="text-xs text-zinc-400 py-2" role="status">
          Cargando titulares…
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-amber-300">
          {error.message}
        </p>
      )}

      {data && !data.items.length && (
        <div className="py-3 border-t border-white/[0.06] text-xs text-zinc-400 space-y-2">
          <p>Sin noticias recientes en esta fuente para este instrumento.</p>
          {intel?.summary && (
            <p className="text-xs text-zinc-300 border-t border-white/[0.06] pt-2 leading-relaxed">
              <span className="font-medium text-sky-300">Nota técnica ai4trade: </span>
              {intel.summary}
            </p>
          )}
        </div>
      )}

      {data && data.items.length > 0 && (
        <div className="divide-y divide-white/[0.06] border-t border-white/[0.07]">
          {data.items.map((item) => (
            <article key={item.url} className="py-3 first:pt-3 last:pb-1">
              <a
                href={/^https?:\/\//.test(item.url) ? item.url : undefined}
                target="_blank"
                rel="noopener noreferrer"
                className={`text-sm font-medium text-sky-200 hover:text-sky-100 hover:underline break-words rounded ${focusRing}`}
              >
                {item.title}
              </a>
              <p className="mt-1 text-[11px] text-zinc-400">
                <span>{item.publisher || data.source}</span>
                {item.publishedAt && (
                  <>
                    {" · "}
                    <time dateTime={item.publishedAt} className="font-mono tabular-nums">
                      {formatShortDateEs(item.publishedAt)}
                    </time>
                  </>
                )}
              </p>
            </article>
          ))}
        </div>
      )}

      {data && (
        <p className="text-[11px] text-zinc-400 pt-2 border-t border-white/[0.06]">
          {data.source} · Consultado{" "}
          <span className="font-mono tabular-nums">{formatShortDateEs(data.retrievedAt)}</span> · Los
          artículos se abren en su fuente original.
        </p>
      )}
    </section>
  );
}
