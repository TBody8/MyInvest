"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import {
  formatDecimalEs,
  formatMultipleEs,
  formatPercentEs,
  formatShortDateEs,
} from "@/lib/fundamentalFormat";
import type { IndustryPeerRow } from "@/types/fundamentals";

interface IndustryData {
  status: "available" | "unavailable";
  industry?: string;
  source: string;
  retrievedAt: string;
  methodology: string;
  message?: string;
  company?: IndustryPeerRow;
  peers: IndustryPeerRow[];
  peerMedians?: {
    consensusScore?: number | null;
    upsidePct?: number | null;
    peg1Y?: number | null;
    roe?: number | null;
    operatingMargin?: number | null;
    ocfToNetIncome?: number | null;
  };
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

function ConsensusPill({ score }: { score?: number | null }) {
  if (score == null) return <span className="text-zinc-500 font-mono">—</span>;
  const tone =
    score >= 75
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : score >= 55
        ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
        : "bg-rose-500/15 text-rose-300 border-rose-500/30";
  return (
    <span
      className={`inline-flex items-center justify-center min-w-[2.2rem] px-2 py-0.5 rounded-full border text-[11px] font-mono font-semibold tabular-nums ${tone}`}
    >
      {Math.round(score)}
    </span>
  );
}

function ValuationTag({ tag }: { tag?: string | null }) {
  if (!tag || tag === "—") return <span className="text-zinc-500">—</span>;
  const tone =
    tag === "Referencia" || tag === "Mediana"
      ? "text-zinc-300"
      : tag === "Menos exig."
        ? "text-emerald-400 font-medium"
        : tag === "Más exig."
          ? "text-amber-300 font-medium"
          : "text-zinc-400";
  return <span className={`text-[11px] whitespace-nowrap ${tone}`}>{tag}</span>;
}

export default function IndustryComparison({
  ticker,
  onSelectTicker,
}: {
  ticker: string;
  onSelectTicker?: (sym: string) => void;
}) {
  const { data, isPending, error, refetch } = useQuery<IndustryData>({
    queryKey: ["fundamentals-industry-v2", ticker],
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

  const med = data?.peerMedians ?? {};

  return (
    <section
      aria-label="Comparación de industria"
      className="rounded-xl border border-white/[0.07] bg-[#0e131f]/70 p-4 sm:p-5 space-y-4 font-sans"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <Building2 className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white truncate">
            {ticker} · Comparativa frente a pares
          </h2>
        </div>
        {data?.company?.date && (
          <span className="text-[11px] text-zinc-400 font-mono tabular-nums shrink-0">
            Cierre {formatShortDateEs(data.company.date)}
          </span>
        )}
      </div>

      {isPending && (
        <p className="text-xs text-zinc-400 py-2">
          Verificando empresas comparables, consenso, valoración y márgenes…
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
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-zinc-300 font-medium">
              {data.industry || "Industria no identificada"}
            </span>
            {data.peers.length > 0 && (
              <span className="text-zinc-400 font-mono tabular-nums">
                {data.peers.length} comparables verificados
              </span>
            )}
          </div>

          {/* Desktop Rich Peer Table (Captura 4) */}
          {data.company && data.peers.length > 0 && (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <caption className="sr-only">
                    Comparativa detallada del activo frente a sus pares de industria
                  </caption>
                  <thead>
                    <tr className="border-b border-white/[0.08] text-zinc-400">
                      <th className="py-2 pr-3 font-medium">Empresa</th>
                      <th className="py-2 px-2 text-center font-medium">Consenso</th>
                      <th className="py-2 px-2 text-right font-medium">Potencial</th>
                      <th className="py-2 px-2 text-right font-medium">PEG 1A</th>
                      <th className="py-2 px-2 text-center font-medium">Valoración</th>
                      <th className="py-2 px-2 text-right font-medium">ROE</th>
                      <th className="py-2 px-2 text-right font-medium">Margen Op.</th>
                      <th className="py-2 pl-2 text-right font-medium">OCF/BN</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {/* Fixed Row 1: Target Company */}
                    <tr className="bg-emerald-500/[0.07]">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-semibold text-emerald-300">
                          {data.company.ticker}
                        </div>
                        <div className="text-[11px] text-zinc-400">este activo</div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <ConsensusPill score={data.company.consensusScore} />
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums font-medium ${
                          data.company.upsidePct == null
                            ? "text-zinc-500"
                            : data.company.upsidePct >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                        }`}
                      >
                        {formatPercentEs(data.company.upsidePct, 1, true)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                        {formatDecimalEs(data.company.peg1Y, 2)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <ValuationTag tag="Referencia" />
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(data.company.roe, 0)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                        {formatPercentEs(data.company.operatingMargin, 0)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-zinc-200">
                        {formatMultipleEs(data.company.ocfToNetIncome, 2)}
                      </td>
                    </tr>

                    {/* Fixed Row 2: Median */}
                    <tr className="bg-white/[0.03]">
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-zinc-200">Mediana</div>
                        <div className="text-[11px] text-zinc-400">de los comparables</div>
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <ConsensusPill score={med.consensusScore} />
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                          med.upsidePct == null
                            ? "text-zinc-500"
                            : med.upsidePct >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
                        }`}
                      >
                        {formatPercentEs(med.upsidePct, 1, true)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-300">
                        {formatDecimalEs(med.peg1Y, 2)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <ValuationTag tag="Mediana" />
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-300">
                        {formatPercentEs(med.roe, 0)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-300">
                        {formatPercentEs(med.operatingMargin, 0)}
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-zinc-300">
                        {formatMultipleEs(med.ocfToNetIncome, 2)}
                      </td>
                    </tr>

                    {/* Peer Rows */}
                    {data.peers.map((p) => (
                      <tr
                        key={p.ticker}
                        onClick={() => onSelectTicker?.(p.ticker)}
                        tabIndex={onSelectTicker ? 0 : undefined}
                        onKeyDown={(e) => {
                          if (onSelectTicker && (e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onSelectTicker(p.ticker);
                          }
                        }}
                        className={
                          onSelectTicker
                            ? "cursor-pointer hover:bg-white/[0.03] focus-visible:outline-none focus-visible:bg-white/[0.05] transition-colors"
                            : undefined
                        }
                      >
                        <td className="py-2.5 pr-3">
                          <div className="font-mono font-semibold text-white">{p.ticker}</div>
                          <div className="text-[11px] text-zinc-400 truncate max-w-[170px]">
                            {p.name}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <ConsensusPill score={p.consensusScore} />
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right font-mono tabular-nums ${
                            p.upsidePct == null
                              ? "text-zinc-500"
                              : p.upsidePct >= 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                          }`}
                        >
                          {formatPercentEs(p.upsidePct, 1, true)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                          {formatDecimalEs(p.peg1Y, 2)}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <ValuationTag tag={p.valuationTag} />
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                          {formatPercentEs(p.roe, 0)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums text-zinc-200">
                          {formatPercentEs(p.operatingMargin, 0)}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-zinc-200">
                          {formatMultipleEs(p.ocfToNetIncome, 2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Peer Cards (390px zero-overflow) */}
              <div className="md:hidden space-y-2.5">
                {[
                  { ...data.company, _kind: "target" as const },
                  {
                    ticker: "Mediana",
                    name: "de los comparables",
                    date: "",
                    currency: "",
                    consensusScore: med.consensusScore ?? null,
                    upsidePct: med.upsidePct ?? null,
                    peg1Y: med.peg1Y ?? null,
                    valuationTag: "Mediana",
                    roe: med.roe ?? null,
                    operatingMargin: med.operatingMargin ?? null,
                    ocfToNetIncome: med.ocfToNetIncome ?? null,
                    _kind: "median" as const,
                  },
                  ...data.peers.map((p) => ({ ...p, _kind: "peer" as const })),
                ].map((row) => (
                  <div
                    key={row.ticker}
                    onClick={() => row._kind === "peer" && onSelectTicker?.(row.ticker)}
                    role={row._kind === "peer" && onSelectTicker ? "button" : undefined}
                    tabIndex={row._kind === "peer" && onSelectTicker ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (
                        row._kind === "peer" &&
                        onSelectTicker &&
                        (e.key === "Enter" || e.key === " ")
                      ) {
                        e.preventDefault();
                        onSelectTicker(row.ticker);
                      }
                    }}
                    className={`rounded-lg border p-3 space-y-2 ${
                      row._kind === "target"
                        ? "border-emerald-500/30 bg-emerald-500/[0.07]"
                        : row._kind === "median"
                          ? "border-white/[0.1] bg-white/[0.03]"
                          : `border-white/[0.06] bg-[#0a0e17]/70 ${
                              onSelectTicker
                                ? "cursor-pointer hover:border-white/[0.14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 transition-colors"
                                : ""
                            }`
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-semibold text-xs text-white">
                            {row.ticker}
                          </span>
                          {row._kind !== "median" && <ValuationTag tag={row.valuationTag} />}
                        </div>
                        <span className="text-[11px] text-zinc-400 block truncate">
                          {row._kind === "target" ? "este activo" : row.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <ConsensusPill score={row.consensusScore} />
                        <span
                          className={`text-xs font-mono tabular-nums font-semibold ${
                            row.upsidePct == null
                              ? "text-zinc-500"
                              : row.upsidePct >= 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                          }`}
                        >
                          {formatPercentEs(row.upsidePct, 1, true)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-white/[0.06] text-[11px]">
                      <div>
                        <span className="text-zinc-500 block">PEG 1A</span>
                        <span className="font-mono text-zinc-200 tabular-nums">
                          {formatDecimalEs(row.peg1Y, 2)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">ROE</span>
                        <span className="font-mono text-zinc-200 tabular-nums">
                          {formatPercentEs(row.roe, 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">Mg. Op.</span>
                        <span className="font-mono text-zinc-200 tabular-nums">
                          {formatPercentEs(row.operatingMargin, 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-500 block">OCF/BN</span>
                        <span className="font-mono text-zinc-200 tabular-nums">
                          {formatMultipleEs(row.ocfToNetIncome, 2)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Percentage Summary Table (collapsible for clean hierarchy) */}
          {data.metrics.length > 0 && (
            <details className="text-xs text-zinc-400 pt-1">
              <summary className="cursor-pointer text-zinc-300 hover:text-white transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60">
                Resumen porcentual frente a mediana del grupo ({data.metrics.length} métricas)
              </summary>
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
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
                        <th className="py-2 pr-3 font-normal text-zinc-200">
                          {METRIC_NAMES[row.key] || row.key}
                        </th>
                        <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-sky-300">
                          {formatPercentEs(row.company, 1)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-zinc-200">
                          {formatPercentEs(row.median, 1)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums text-zinc-400">
                          {row.count}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}

          <p className="text-[11px] text-zinc-400 leading-relaxed pt-2 border-t border-white/[0.06]">
            Fuente: {data.source} · Consultado {formatShortDateEs(data.retrievedAt)}. Ratios
            calculados en la divisa de cada empresa; cierres fiscales con diferencia máxima de 120
            días.
          </p>
        </>
      )}
    </section>
  );
}
