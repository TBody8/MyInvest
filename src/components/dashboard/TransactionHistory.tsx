"use client";

import { useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { T212Transaction } from "@/types/trading212";
import { formatEur } from "@/lib/utils";

interface TransactionHistoryProps {
  transactions?: T212Transaction[];
}

export default function TransactionHistory({
  transactions = [],
}: TransactionHistoryProps) {
  const [showAll, setShowAll] = useState(false);
  const safeTransactions = Array.isArray(transactions) ? transactions : [];
  const visibleTransactions = showAll ? safeTransactions : safeTransactions.slice(0, 5);

  const getTypeLabel = (type: string) => {
    switch (type) {
      case "DEPOSIT":
        return "Depósito de fondos";
      case "WITHDRAW":
      case "WITHDRAWAL":
        return "Retirada";
      case "INTEREST":
      case "INTEREST_ON_FREE_CASH":
        return "Interés por efectivo";
      default:
        return type;
    }
  };

  return (
    <section className="border-t border-white/[0.06] pt-4 pb-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
          Movimientos Recientes
        </div>
        {safeTransactions.length > 5 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-[10px] font-mono text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            {showAll ? "Mostrar menos" : `Ver todos (${safeTransactions.length})`}
          </button>
        )}
      </div>

      <div className="divide-y divide-white/[0.03]">
        {visibleTransactions.map((tx) => {
          if (!tx) return null;
          const isDeposit = tx.amount >= 0;
          const txDate = new Date(tx.dateTime);
          const formattedDate = !isNaN(txDate.getTime())
            ? format(txDate, "d MMM yyyy", { locale: es })
            : tx.dateTime;

          return (
            <div
              key={tx.id}
              className="flex items-center justify-between py-2.5 text-xs font-mono"
            >
              <div>
                <div className="flex items-center gap-1.5 text-zinc-200 font-medium">
                  <span>{getTypeLabel(tx.type)}</span>
                  {tx.broker && (
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                        tx.broker === "REVOLUT"
                          ? "bg-zinc-500/15 text-zinc-300 border border-zinc-500/25"
                          : "bg-sky-500/15 text-sky-300 border border-sky-500/25"
                      }`}
                    >
                      {tx.broker === "REVOLUT" ? "REV" : "T212"}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-zinc-500">{formattedDate}</div>
              </div>

              <div className="text-right">
                <span
                  className={`font-semibold tabular-nums ${
                    isDeposit ? "text-profit" : "text-loss"
                  }`}
                >
                  {isDeposit ? "+" : "-"}{formatEur(Math.abs(tx.amount))}
                </span>
              </div>
            </div>
          );
        })}

        {safeTransactions.length === 0 && (
          <div className="py-4 text-center text-xs text-zinc-600 font-mono">
            No hay movimientos registrados.
          </div>
        )}
      </div>
    </section>
  );
}
