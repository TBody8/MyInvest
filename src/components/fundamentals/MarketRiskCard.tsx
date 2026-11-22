"use client";

import { useQuery } from "@tanstack/react-query";
import type { MarketRisk } from "@/types/fundamentals";

export default function MarketRiskCard({ ticker }: { ticker: string }) {
  const { data, isPending, error, refetch } = useQuery<MarketRisk>({
    queryKey: ["market-risk", ticker],
    queryFn: async () => {
      const response = await fetch(`/api/fundamentals/risk?ticker=${encodeURIComponent(ticker)}`);
      if (!response.ok) throw new Error("Riesgo de mercado no disponible");
      return response.json();
    },
    staleTime: 6 * 60 * 60_000, retry: 1,
  });
  return <section aria-label="Riesgo de mercado" className="rounded-xl border border-white/10 p-3 space-y-2">
    <div className="flex items-center justify-between flex-wrap gap-3 text-xs">
      <h2 className="font-semibold">Riesgo de mercado</h2>
      <div className="flex flex-wrap gap-4 text-zinc-400">
        <span>Volatilidad 1 año <strong className="ml-1 text-zinc-100 tabular-nums">{data?.volatility != null ? `${data.volatility.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%` : isPending ? "…" : "—"}</strong></span>
        <span>Beta · S&P 500 <strong className="ml-1 text-zinc-100 tabular-nums">{data?.beta != null ? data.beta.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : isPending ? "…" : "—"}</strong></span>
      </div>
    </div>
    {error && <p role="alert" className="text-xs text-zinc-400">{error.message}. <button onClick={() => void refetch()} className="underline">Reintentar</button></p>}
    <details className="text-[11px] text-zinc-400">
      <summary className="cursor-pointer">Método y cobertura</summary>
      <div className="mt-2 space-y-1 leading-relaxed">
        <p>Cálculo propio con cierres diarios ajustados, sin la sesión en curso. Ventana solicitada: 1 año. Volatilidad: desviación muestral de rendimientos diarios × √252. Beta: covarianza acción/índice dividida por la varianza del S&P 500 (^GSPC), en fechas comunes. Mínimo: 180 rendimientos válidos.</p>
        <p>Precios en la divisa de cotización de cada activo, sin conversión de divisas; las bolsas y sus horarios pueden diferir. Beta es sensibilidad histórica, no una predicción ni un indicador de calidad del negocio.</p>
        {data && <p>{data.source} · {data.observations} rendimientos ({data.start || "—"} – {data.end || "—"}); beta: {data.betaObservations} pares ({data.betaStart || "—"} – {data.betaEnd || "—"}). Consultado {new Date(data.retrievedAt).toLocaleString("es-ES")}.</p>}
      </div>
    </details>
  </section>;
}
