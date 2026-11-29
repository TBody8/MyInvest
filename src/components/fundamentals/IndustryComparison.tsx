"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { formatPercentEs, formatShortDateEs } from "@/lib/fundamentalFormat";

interface IndustryData {
  status: "available" | "unavailable";
  industry?: string;
  source: string;
  retrievedAt: string;
  methodology: string;
  message?: string;
  company?: { ticker: string; date: string; currency: string };
  peers: Array<{ ticker: string; name: string; date: string; currency: string }>;
  metrics: Array<{
    key: string;
    company: number | null;
    median: number | null;
    count: number;
  }>;
}

const METRIC_NAMES: Record<string, string> = {
  grossMargin: "Margen bruto",
  operatingMargin: "Margen operativo",
  netMargin: "Margen neto",
  capexToRevenue: "CapEx / ingresos",
  revenueYoY: "Crecimiento interanual de ingresos",
};

export default function IndustryComparison({ ticker }: { ticker: string }) {
  const { data, isPending, error, refetch } = useQuery<IndustryData>({
    queryKey: ["fundamentals-industry", ticker],
    queryFn: async () => {
      const response = await fetch(
        `/api/fundamentals/industry?ticker=${encodeURIComponent(ticker)}`,
      );
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Comparación no disponible");
      return json;
    },
    staleTime: 24 * 60 * 60_000,
    retry: false,
  });

  return (
    <section
      aria-label="Comparación de industria"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-3.5 font-sans"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white truncate">
            {ticker} · Empresa frente a industria
          </h2>
        </div>
        {data?.company?.date && (
          <span className="text-[11px] text-zinc-400 font-mono tabular-nums shrink-0">
            Cierre {formatShortDateEs(data.company.date)}
          </span>
        )}
      </div>

      <p className="text-xs text-zinc-400 leading-relaxed">
        Referencia independiente del selector: ejercicios anuales publicados. No se mezclan trimestres con años ni se compara tamaño absoluto.
      </p>

      {isPending && (
        <p className="text-xs text-zinc-400 py-2">
          Verificando empresas comparables, cierres fiscales y métricas…
        </p>
      )}

      {error && (
        <p role="alert" className="text-xs text-amber-300 flex flex-wrap items-center gap-2">
          <span>{error.message}</span>
          <button
            type="button"
            onClick={() => refetch()}
            className="underline text-sky-300 hover:text-sky-200 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
          >
            Reintentar
          </button>
        </p>
      )}

      {data?.message && <p className="text-xs text-amber-300">{data.message}</p>}

      {data && (
        <>
          <p className="text-xs text-zinc-300">
            {data.industry || "Industria no identificada"}
          </p>

          {data.metrics.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <caption className="sr-only">
                  Comparación porcentual con mediana de empresas de la misma industria
                </caption>
                <thead>
                  <tr className="border-b border-white/[0.07] text-zinc-400">
                    <th className="py-2 pr-3 font-medium">Métrica</th>
                    <th className="py-2 px-2 text-right font-medium">{ticker}</th>
                    <th className="py-2 px-2 text-right font-medium">Mediana grupo</th>
                    <th className="py-2 pl-2 text-right font-medium">Muestra</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.metrics.map((row) => (
                    <tr key={row.key}>
                      <th className="py-2.5 pr-3 font-normal text-zinc-200">
                        {METRIC_NAMES[row.key] || row.key}
                      </th>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-medium text-sky-300">
                        {formatPercentEs(row.company, 1)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(row.median, 1)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-zinc-400">
                        {row.count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data.peers.length > 0 && (
            <details className="text-xs text-zinc-400 pt-1">
              <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
                Empresas incluidas y cierres ({data.peers.length})
              </summary>
              <ul className="mt-2.5 divide-y divide-white/[0.05] text-zinc-400">
                {data.peers.map((p) => (
                  <li
                    key={p.ticker}
                    className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      <span className="font-mono text-zinc-200 font-medium">
                        {p.ticker}
                      </span>{" "}
                      · {p.name}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                      {formatShortDateEs(p.date)} · {p.currency || "N/D"}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <p className="text-[11px] text-zinc-400 leading-relaxed pt-2 border-t border-white/[0.06]">
            Fuente: {data.source} · Consultado {formatShortDateEs(data.retrievedAt)}. Modelos de negocio, políticas contables y cierres distintos pueden limitar la comparación.
          </p>
        </>
      )}
    </section>
  );
}
