"use client";

import { useQuery } from "@tanstack/react-query";

interface IndustryData {
  status: "available" | "unavailable";
  industry?: string;
  source: string;
  retrievedAt: string;
  methodology: string;
  message?: string;
  company?: { ticker: string; date: string; currency: string };
  peers: Array<{ ticker: string; name: string; date: string; currency: string }>;
  metrics: Array<{ key: string; company: number | null; median: number | null; count: number }>;
}
const names: Record<string, string> = {
  grossMargin: "Margen bruto", operatingMargin: "Margen operativo", netMargin: "Margen neto",
  capexToRevenue: "CapEx / ingresos", revenueYoY: "Crecimiento interanual de ingresos",
};
const pct = (value: number | null) => value == null ? "—" : `${value.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`;

export default function IndustryComparison({ ticker }: { ticker: string }) {
  const { data, isPending, error, refetch } = useQuery<IndustryData>({
    queryKey: ["fundamentals-industry", ticker],
    queryFn: async () => {
      const response = await fetch(`/api/fundamentals/industry?ticker=${encodeURIComponent(ticker)}`);
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Comparación no disponible");
      return json;
    }, staleTime: 24 * 60 * 60_000, retry: false,
  });
  return <section className="rounded-xl border border-white/10 p-4 space-y-3" aria-label="Comparación de industria">
    <h2 className="text-sm font-semibold">{ticker} · Empresa vs. industria</h2>
    <p className="text-xs text-zinc-400">Referencia independiente del selector: ejercicios anuales publicados. No se mezclan trimestres con años ni se compara el tamaño absoluto de las empresas.</p>
    {isPending && <p className="text-xs text-zinc-400">Verificando empresas, cierres fiscales y métricas… La primera consulta puede tardar más que las cuentas.</p>}
    {error && <p role="alert" className="text-xs text-amber-200">{error.message} <button onClick={() => refetch()} className="underline">Reintentar</button></p>}
    {data?.message && <p className="text-xs text-amber-200">{data.message}</p>}
    {data && <>
      <p className="text-xs text-zinc-300">{data.industry || "Industria no identificada"}{data.company ? ` · Cierre de ${ticker}: ${data.company.date}` : ""}</p>
      {data.metrics.length > 0 && <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <caption className="sr-only">Comparación porcentual con mediana de empresas de la misma industria</caption>
          <thead className="text-zinc-400"><tr><th className="p-2">Métrica</th><th className="p-2">{ticker}</th><th className="p-2">Mediana del grupo</th><th className="p-2">N.º datos</th></tr></thead>
          <tbody>{data.metrics.map(row => <tr key={row.key} className="border-t border-white/10">
            <th className="p-2 font-normal">{names[row.key] || row.key}</th>
            <td className="p-2 text-sky-200 tabular-nums">{pct(row.company)}</td>
            <td className="p-2 tabular-nums">{pct(row.median)}</td><td className="p-2">{row.count}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {data.peers.length > 0 && <details className="text-xs">
        <summary className="cursor-pointer text-sky-200">Empresas incluidas y fechas ({data.peers.length})</summary>
        <ul className="mt-2 space-y-2 text-zinc-400">{data.peers.map(p => <li key={p.ticker}>{p.ticker} · {p.name} · {p.date} · {p.currency || "Divisa no indicada"}</li>)}</ul>
      </details>}
      <p className="text-[11px] text-zinc-500">Fuente: {data.source} · Consultado {new Date(data.retrievedAt).toLocaleString("es-ES")}. Modelos de negocio, políticas contables y cierres distintos pueden limitar la comparación. Un valor superior no implica una mejor inversión.</p>
    </>}
  </section>;
}
