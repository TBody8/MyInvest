"use client";

import { Coins } from "lucide-react";
import { FundamentalHistoryPoint, HistoricalMedians } from "@/types/fundamentals";
import CapexChart from "./CapexChart";

interface CashFlowCardProps {
  history: FundamentalHistoryPoint[];
  medians: HistoricalMedians;
  currency: string;
}

function formatAmount(val: number | null | undefined, sign: string): string {
  if (val == null) return "N/D";
  const abs = Math.abs(val);
  const prefix = val < 0 ? "-" : "";
  if (abs >= 1e12) return `${prefix}${sign}${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${prefix}${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${prefix}${sign}${(abs / 1e6).toFixed(1)}M`;
  return `${prefix}${sign}${abs.toFixed(2)}`;
}

export default function CashFlowCard({
  history,
  medians,
  currency,
}: CashFlowCardProps) {
  const currencySign = currency === "EUR" ? "€" : currency === "GBP" ? "£" : currency === "USD" ? "$" : `${currency} `;

  // Tomar el periodo más reciente cerrado
  const latest = history.length > 0 ? history[history.length - 1] : null;

  const ocf = latest?.operatingCashFlow ?? null;
  const capex = latest?.capex ?? null;
  const fcf = latest?.freeCashFlow ?? null;
  const conversion = latest?.cashConversion ?? null;
  const capexCov = latest?.capexCoverage ?? null;
  const fcfPerShare = latest?.fcfPerShare ?? null;

  const operatingConversion = ocf != null && latest?.netIncome != null && latest.netIncome > 0 ? ocf / latest.netIncome * 100 : null;

  return (
    <div className="space-y-3.5">
    <CapexChart history={history} currency={currency} />
    <div className="p-3.5 sm:p-4 rounded-xl bg-[#080b11]/90 border border-white/[0.08] backdrop-blur-md space-y-3.5 font-mono">
      {/* 1. Cabecera */}
      <div className="flex items-center justify-between pb-2 border-b border-white/[0.05]">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white uppercase tracking-wider">
          <Coins className="w-4 h-4 text-sky-400" />
          <span>Flujo de Caja, CapEx y Conversión</span>
        </div>
        <span className="text-[10px] text-zinc-400">
          Periodo {latest?.period || "Reciente"}
        </span>
      </div>

      {/* 2. Visualizador en 3 Columnas: OCF - CapEx = FCF */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {/* Flujo Operativo (OCF) */}
        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
          <span className="text-[10px] text-zinc-400 block uppercase font-bold">
            Flujo de Caja Operativo
          </span>
          <span className={`text-sm sm:text-base font-bold ${ocf != null && ocf < 0 ? "text-rose-400" : "text-emerald-400"} tabular-nums block mt-1`}>
            {formatAmount(ocf, currencySign)}
          </span>
          <span className="text-[9.5px] text-zinc-500 font-sans block mt-0.5">
            Caja neta generada por el negocio
          </span>
        </div>

        {/* CapEx (Inversión en Capital) */}
        <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.05]">
          <span className="text-[10px] text-zinc-400 block uppercase font-bold">
            CapEx (Inversión Capital)
          </span>
          <span className="text-sm sm:text-base font-bold text-amber-400 tabular-nums block mt-1">
            {formatAmount(capex, currencySign)}
          </span>
          <span className="text-[9.5px] text-zinc-500 font-sans block mt-0.5">
            Desembolso publicado en activos de capital
          </span>
        </div>

        {/* Flujo Libre de Caja (FCF) */}
        <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20">
          <span className="text-[10px] text-sky-300 block uppercase font-bold">
            Free Cash Flow (FCF)
          </span>
          <span className={`text-sm sm:text-base font-bold ${fcf != null && fcf < 0 ? "text-rose-400" : "text-sky-300"} tabular-nums block mt-1`}>
            {formatAmount(fcf, currencySign)}
          </span>
          <span className="text-[9.5px] text-sky-400/80 font-sans block mt-0.5">
            Flujo operativo menos inversión en capital
          </span>
        </div>
      </div>

      {/* 3. Diagnóstico de Calidad: Conversión de Beneficio en Caja y Cobertura CapEx */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        {/* Ratio de Conversión */}
        <div className="p-3 rounded-xl bg-black/40 border border-white/[0.06] space-y-1.5">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-400 font-bold">FCF / beneficio neto</span>
            <span className="font-bold tabular-nums text-xs text-sky-200">
              {conversion != null ? `${conversion.toFixed(1)}%` : "N/D"}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="text-zinc-400">Flujo operativo / beneficio neto</span>
            <strong className="tabular-nums text-xs text-zinc-200">{operatingConversion != null ? `${operatingConversion.toFixed(1)}%` : "N/D"}</strong>
          </div>
          <p className="text-[10px] text-zinc-500">Antes y después del CapEx; sin calificación automática.</p>
        </div>

        {/* Cobertura de CapEx & FCF por Acción */}
        <div className="p-3 rounded-xl bg-black/40 border border-white/[0.06] flex items-center justify-between">
          <div>
            <span className="text-[10px] text-zinc-400 block uppercase font-bold">
              Cobertura del CapEx
            </span>
            <span className="text-xs sm:text-sm font-bold text-white tabular-nums mt-0.5 block">
              {capexCov != null ? `${capexCov.toFixed(1)}x` : "N/D"}
            </span>
            <span className="text-[9px] text-zinc-500 font-sans">
              Veces que la caja cubre la inversión
            </span>
          </div>

          {fcfPerShare != null && (
            <div className="text-right">
              <span className="text-[10px] text-zinc-400 block uppercase font-bold">
                FCF por Acción
              </span>
              <span className="text-xs sm:text-sm font-bold text-sky-400 tabular-nums mt-0.5 block">
                {currencySign}{fcfPerShare.toFixed(2)}
              </span>
              <span className="text-[9px] text-zinc-500 font-sans">
                Flujo neto por título
              </span>
            </div>
          )}
        </div>
      </div>
      <details className="text-xs text-zinc-400">
        <summary className="cursor-pointer text-zinc-200">Flujos, asignación de capital y cobertura histórica</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-[11px] whitespace-nowrap text-right">
            <caption className="text-left text-zinc-500 pb-2">Datos publicados y ratios calculados · {currency}</caption>
            <thead><tr><th className="p-2 text-left">Período</th>{["Flujo operativo", "Inversión", "Financiación", "OCF / beneficio", "FCF / beneficio", "Dividendos", "Recompras", "Dividendos / FCF", "Acciones diluidas medias"].map(label => <th className="p-2 font-normal" key={label}>{label}</th>)}</tr></thead>
            <tbody>{history.map(p => <tr key={p.date} className="border-t border-white/5">
              <th className="p-2 text-left font-normal">{p.period}</th>
              {[p.operatingCashFlow, p.investingCashFlow, p.financingCashFlow].map((v, i) => <td key={i} className="p-2 tabular-nums">{formatAmount(v, currencySign)}</td>)}
              <td className="p-2">{p.operatingCashConversion != null ? `${p.operatingCashConversion.toFixed(1)}%` : "—"}</td>
              <td className="p-2">{p.cashConversion != null ? `${p.cashConversion.toFixed(1)}%` : "—"}</td>
              <td className="p-2">{formatAmount(p.dividendsPaid, currencySign)}</td>
              <td className="p-2">{formatAmount(p.repurchases, currencySign)}</td>
              <td className="p-2">{p.dividendsPaid != null && p.freeCashFlow != null && p.freeCashFlow > 0 ? `${(p.dividendsPaid / p.freeCashFlow * 100).toFixed(1)}%` : "—"}</td>
              <td className="p-2">{p.dilutedShares != null ? p.dilutedShares.toLocaleString("es-ES", { maximumFractionDigits: 0 }) : "—"}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed">Los flujos de inversión y financiación conservan su signo; dividendos y recompras muestran desembolsos positivos. No son recompras netas de emisiones. Las acciones son medias diluidas del período, no acciones al cierre; su cambio no demuestra por sí solo dilución. La conversión requiere beneficio positivo. El circulante y partidas puntuales pueden alterar un ejercicio. CapEx de mantenimiento y crecimiento: sin desglose verificado. No se inventan años ausentes.</p>
      </details>
    </div>
    </div>
  );
}
