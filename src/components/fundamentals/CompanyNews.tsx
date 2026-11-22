"use client";

import { useQuery } from "@tanstack/react-query";
import { useRef } from "react";
import { RotateCw, TrendingUp, TrendingDown, Minus, Activity } from "lucide-react";
import { StockIntelResponse } from "@/lib/ai4trade";

interface NewsData {
  source: string;
  retrievedAt: string;
  items: Array<{ title: string; url: string; publisher: string | null; publishedAt: string | null }>;
}

export default function CompanyNews({ ticker }: { ticker: string }) {
  const force = useRef(false);

  // 1. Noticias primarias de la empresa
  const { data, isPending, isFetching, error, refetch } = useQuery<NewsData>({
    queryKey: ["company-news", ticker],
    queryFn: async () => {
      const refresh = force.current;
      force.current = false;
      const res = await fetch(`/api/fundamentals/news?ticker=${encodeURIComponent(ticker)}${refresh ? "&force=true" : ""}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Noticias no disponibles");
      return json;
    },
    staleTime: 15 * 60_000,
  });

  // 2. Inteligencia cuantitativa y sentimiento social de ai4trade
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
      ? { label: intel?.trendStatus || "Constructivo / Alcista", color: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20", icon: TrendingUp }
      : sentimentLabel === "Bearish"
      ? { label: intel?.trendStatus || "Presión Bajista", color: "bg-rose-500/10 text-rose-400 border-rose-500/20", icon: TrendingDown }
      : { label: intel?.trendStatus || "Neutral", color: "bg-amber-500/10 text-amber-400 border-amber-500/20", icon: Minus };

  const SentimentIcon = sentimentBadge.icon;

  return (
    <section className="rounded-xl border border-white/10 p-4 space-y-3 font-mono" aria-label="Noticias de la empresa">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">{ticker} · Noticias y Sentimiento</h2>
        <button
          aria-label="Actualizar noticias"
          title="Actualizar noticias"
          disabled={isFetching}
          onClick={() => {
            force.current = true;
            void refetch();
          }}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/5 disabled:opacity-40 transition-colors"
        >
          <RotateCw aria-hidden="true" className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Píldora de Inteligencia y Sentimiento Social (ai4trade) */}
      {intel?.available && (
        <div className="p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] flex items-center justify-between flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-zinc-400 text-[11px]">Consenso Cuantitativo:</span>
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${sentimentBadge.color}`}>
              <SentimentIcon className="w-2.5 h-2.5" />
              {sentimentBadge.label}
            </span>
          </div>

          {intel.supportLevels && intel.supportLevels.length > 0 && (
            <div className="text-[10px] text-zinc-500 flex items-center gap-2">
              <span>Soporte: ${intel.supportLevels[0].toFixed(2)}</span>
              {intel.resistanceLevels && intel.resistanceLevels.length > 0 && (
                <span>· Resistencia: ${intel.resistanceLevels[0].toFixed(2)}</span>
              )}
            </div>
          )}
        </div>
      )}

      <p className="text-xs text-zinc-400 font-sans">
        Titulares asociados al símbolo de esta empresa. No constituyen recomendaciones de inversión.
      </p>

      {isPending && <p className="text-xs text-zinc-400">Cargando titulares…</p>}
      {error && <p role="alert" className="text-xs text-amber-300">{error.message}</p>}
      {data && !data.items.length && (
        <div className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.04] text-xs text-zinc-400">
          <p>Sin noticias recientes en esta fuente para este instrumento.</p>
          {intel?.summary && (
            <p className="mt-2 text-[11px] text-zinc-300 font-sans border-t border-white/[0.06] pt-2">
              <span className="font-bold text-sky-400 font-mono">Nota técnica ai4trade: </span>
              {intel.summary}
            </p>
          )}
        </div>
      )}

      {data?.items.map((item) => (
        <article key={item.url} className="border-t border-white/10 pt-3">
          <a
            href={/^https?:\/\//.test(item.url) ? item.url : undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-sky-200 hover:underline break-words"
          >
            {item.title}
          </a>
          <p className="mt-1 text-[11px] text-zinc-400">
            {item.publisher || data.source}
            {item.publishedAt ? ` · ${new Date(item.publishedAt).toLocaleString("es-ES")}` : ""}
          </p>
        </article>
      ))}

      {data && (
        <p className="text-[11px] text-zinc-500">
          {data.source} · Consultado: {new Date(data.retrievedAt).toLocaleString("es-ES")} · El artículo se abre en su fuente original.
        </p>
      )}
    </section>
  );
}
