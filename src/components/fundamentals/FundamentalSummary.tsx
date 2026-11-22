"use client";

import type { FundamentalHistoryPoint, FundamentalSubmenuTab } from "@/types/fundamentals";

const pct = (n: number | null | undefined) => n == null ? "—" : `${n.toLocaleString("es-ES", { maximumFractionDigits: 1 })}%`;

export default function FundamentalSummary({ history, onNavigate }: {
  history: FundamentalHistoryPoint[];
  onNavigate: (tab: FundamentalSubmenuTab) => void;
}) {
  const latest = history.at(-1);
  if (!latest) return <p className="text-sm text-zinc-400">Sin cuentas publicadas suficientes para resumir esta empresa.</p>;
  const cashToProfit = latest.operatingCashFlow != null && latest.netIncome != null && latest.netIncome > 0
    ? latest.operatingCashFlow / latest.netIncome * 100 : null;
  const cards: Array<{ title: string; value: string; description: string; tab: FundamentalSubmenuTab }> = [
    { title: "¿Crece el negocio?", value: `Ingresos interanuales: ${pct(latest.revenueYoY)}`,
      description: `Beneficio neto interanual: ${pct(latest.netIncomeYoY)}.`, tab: "business" },
    { title: "¿El beneficio se convierte en efectivo?", value: `Flujo operativo / beneficio: ${pct(cashToProfit)}`,
      description: "Antes del CapEx; no se interpreta con beneficio nulo o negativo.", tab: "strength" },
    { title: "¿Crece de forma rentable?", value: `Margen operativo: ${pct(latest.operatingMargin)}`,
      description: "Beneficio operativo conservado por cada 100 de ventas.", tab: "business" },
    { title: "¿Cómo está su deuda?", value: `Deuda neta / EBITDA: ${latest.netDebtToEbitda != null ? `${latest.netDebtToEbitda.toLocaleString("es-ES", { maximumFractionDigits: 1 })}x` : "—"}`,
      description: "Ratio de cuentas anuales o TTM; no resume por sí solo la liquidez.", tab: "strength" },
  ];
  const previous = history.at(-2);
  const observations: string[] = [];
  if (previous && latest.netIncome != null && previous.netIncome != null && latest.operatingCashFlow != null && previous.operatingCashFlow != null
      && latest.netIncome > previous.netIncome && latest.operatingCashFlow < previous.operatingCashFlow)
    observations.push("El beneficio sube respecto al período anterior, pero el flujo operativo baja.");
  if (previous && latest.operatingMargin != null && previous.operatingMargin != null && latest.operatingMargin < previous.operatingMargin)
    observations.push("El margen operativo es inferior al del período anterior.");
  if (latest.freeCashFlow != null && latest.freeCashFlow < 0)
    observations.push("El flujo libre de caja del último período es negativo; revisa inversión y circulante.");
  if (observations.length < 3 && latest.netDebt != null && latest.netDebt < 0)
    observations.push("La caja e inversiones a corto plazo superan la deuda total publicada.");
  return <section aria-label="Resumen de fundamentales" className="space-y-3">
    <div>
      <h2 className="text-sm font-semibold">El negocio en cuatro preguntas</h2>
      <p className="mt-1 text-xs text-zinc-400">Período {latest.period}. Lectura descriptiva de las cuentas, no una puntuación ni una recomendación de inversión.</p>
    </div>
    <div className="grid sm:grid-cols-2 gap-3">
      {cards.map(card => <article key={card.title} className="rounded-xl border border-white/10 bg-white/[0.02] p-4 flex flex-col gap-3">
        <h3 className="text-sm font-semibold">{card.title}</h3>
        <p className="text-sm text-sky-200 tabular-nums">{card.value}</p>
        <p className="text-[11px] text-zinc-400 leading-relaxed flex-1">{card.description}</p>
        <button onClick={() => onNavigate(card.tab)} className="text-xs text-sky-300 text-left hover:underline">Ver detalle →</button>
      </article>)}
    </div>
    {observations.length > 0 && <details className="rounded-xl border border-white/10 p-3 text-xs text-zinc-400">
      <summary className="cursor-pointer text-zinc-200">Qué revisar · {Math.min(observations.length, 3)}</summary>
      <ul className="mt-2 list-disc pl-4 space-y-2">{observations.slice(0, 3).map(note => <li key={note}>{note}</li>)}</ul>
      <p className="mt-2 text-[11px] text-zinc-500">Observaciones calculadas, no recomendaciones. La comparación entre períodos consecutivos puede verse afectada por estacionalidad; los TTM pueden solaparse.</p>
    </details>}
    <details className="rounded-xl border border-white/10 p-3 text-xs text-zinc-400">
      <summary className="cursor-pointer text-zinc-200">Cómo leer estos datos</summary>
      <p className="mt-2 leading-relaxed">Anual muestra ejercicios fiscales; Trimestral, cada trimestre; TTM suma los últimos cuatro trimestres completos. No mezcles esos períodos al comparar. «—» indica que falta información o que el ratio no es interpretable. Las previsiones son estimaciones, no resultados publicados. Un margen o un múltiplo aislado no determina la calidad de una inversión.</p>
    </details>
  </section>;
}
