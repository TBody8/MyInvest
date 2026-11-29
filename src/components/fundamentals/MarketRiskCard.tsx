"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import type { MarketRisk } from "@/types/fundamentals";
import {
  formatDecimalEs,
  formatPercentEs,
  formatShortDateEs,
} from "@/lib/fundamentalFormat";

export default function MarketRiskCard({ ticker }: { ticker: string }) {
  const { data, isPending, error, refetch } = useQuery<MarketRisk>({
    queryKey: ["market-risk", ticker],
    queryFn: async () => {
      const response = await fetch(
        `/api/fundamentals/risk?ticker=${encodeURIComponent(ticker)}`
      );
      if (!response.ok) throw new Error("Riesgo de mercado no disponible");
      return response.json();
    },
    staleTime: 6 * 60 * 60_000,
    retry: 1,
  });

  return (
    <section
      aria-label="Riesgo de mercado"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-sm font-sans font-semibold text-white">
            Riesgo de mercado
          </h2>
          <p className="text-[11px] font-sans text-zinc-400 mt-0.5">
            Sensibilidad histórica a 1 año frente al S&amp;P 500
          </p>
        </div>

        <div className="flex items-center gap-5 sm:gap-6">
          <div>
            <span className="block text-[11px] font-sans text-zinc-400">
              Volatilidad (1A)
            </span>
            <span className="block text-sm sm:text-base font-mono font-semibold text-white tabular-nums mt-0.5">
              {data?.volatility != null
                ? formatPercentEs(data.volatility, 1)
                : isPending
                  ? "…"
                  : "—"}
            </span>
          </div>

          <div className="h-7 w-px bg-white/[0.07]" aria-hidden="true" />

          <div>
            <span className="block text-[11px] font-sans text-zinc-400">
              Beta · S&amp;P 500
            </span>
            <span className="block text-sm sm:text-base font-mono font-semibold text-white tabular-nums mt-0.5">
              {data?.beta != null
                ? formatDecimalEs(data.beta, 2)
                : isPending
                  ? "…"
                  : "—"}
            </span>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 pt-2 border-t border-white/[0.06] text-xs font-sans text-zinc-300"
        >
          <span>{error.message}.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            <span>Reintentar</span>
          </button>
        </div>
      )}

      <details className="pt-2.5 border-t border-white/[0.06] text-[11px] font-sans text-zinc-400">
        <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 rounded">
          Método y cobertura
        </summary>
        <div className="mt-2.5 space-y-1.5 leading-relaxed text-zinc-400">
          <p>
            Cálculo propio con cierres diarios ajustados, sin la sesión en
            curso. Ventana solicitada: 1 año. Volatilidad: desviación muestral
            de rendimientos diarios × √252. Beta: covarianza acción/índice
            dividida por la varianza del S&amp;P 500 (^GSPC) en fechas comunes
            (mínimo 180 rendimientos válidos).
          </p>
          <p>
            Precios en la divisa de cotización de cada activo, sin conversión de
            divisas. Beta refleja sensibilidad histórica, no una predicción ni
            la calidad del negocio.
          </p>
          {data && (
            <p className="font-mono text-[11px] text-zinc-400 tabular-nums pt-0.5">
              {data.source} · {data.observations} rendimientos (
              {data.start || "—"} – {data.end || "—"}) · Beta:{" "}
              {data.betaObservations} pares ({data.betaStart || "—"} –{" "}
              {data.betaEnd || "—"}) · Consultado{" "}
              {formatShortDateEs(data.retrievedAt)}
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
