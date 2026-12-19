"use client";

import { useState, useEffect } from "react";
import { ArrowUpRight, ArrowDownRight, Pencil, X, RotateCcw, Check } from "lucide-react";
import { formatEur, formatPct } from "@/lib/utils";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import ModalPortal from "@/components/ui/ModalPortal";

interface KpiHeaderProps {
  profitLabel?: string;
  investedLabel?: string;
  canEditRevolutCash?: boolean;
  onCashUpdated?: () => void;
  summary?: {
    totalValue: number;
    totalInvested: number;
    freeCash?: number;
    revolutFreeCash?: {
      effectiveAmount: number;
      autoAmount: number;
      manualAmount: number | null;
      source: "manual" | "auto" | "none";
    };
    realProfit: number;
    realProfitPct: number;
    dailyChange: {
      amount: number | null;
      pct: number | null;
    };
  };
}

export default function KpiHeader({
  summary,
  profitLabel = "Beneficio real",
  investedLabel = "Total invertido",
  canEditRevolutCash = false,
  onCashUpdated,
}: KpiHeaderProps) {
  const realProfit = summary?.realProfit ?? 0;
  const realProfitPct = summary?.realProfitPct ?? 0;
  const totalInvested = summary?.totalInvested ?? 0;
  const totalValue = summary?.totalValue ?? 0;
  const freeCash = summary?.freeCash ?? 0;
  const revCash = summary?.revolutFreeCash;
  const dailyAmount = summary?.dailyChange?.amount;
  const dailyPct = summary?.dailyChange?.pct;

  const [isCashModalOpen, setIsCashModalOpen] = useState(false);
  const [cashInput, setCashInput] = useState("");
  const [savingCash, setSavingCash] = useState(false);
  const [cashError, setCashError] = useState("");

  useEffect(() => {
    if (!isCashModalOpen) return;
    const initial = revCash?.manualAmount ?? revCash?.autoAmount ?? 0;
    setCashInput(initial > 0 ? String(initial) : "0");
    setCashError("");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsCashModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isCashModalOpen, revCash?.manualAmount, revCash?.autoAmount]);

  const handleSaveRevolutCash = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(cashInput.replace(",", ".").trim());
    if (!Number.isFinite(parsed) || parsed < 0) {
      setCashError("Introduce un importe válido mayor o igual a 0 €.");
      return;
    }
    setSavingCash(true);
    setCashError("");
    try {
      const res = await fetch("/api/revolut/cash", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: parsed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al guardar");
      setIsCashModalOpen(false);
      onCashUpdated?.();
    } catch (err) {
      setCashError(err instanceof Error ? err.message : "No se pudo guardar.");
    } finally {
      setSavingCash(false);
    }
  };

  const handleResetRevolutCash = async () => {
    setSavingCash(true);
    setCashError("");
    try {
      const res = await fetch("/api/revolut/cash", { method: "DELETE" });
      if (!res.ok) throw new Error("No se pudo restablecer");
      setIsCashModalOpen(false);
      onCashUpdated?.();
    } catch (err) {
      setCashError(err instanceof Error ? err.message : "No se pudo restablecer.");
    } finally {
      setSavingCash(false);
    }
  };

  const isPositive = realProfit >= 0;
  const isDailyPositive = dailyAmount != null && dailyAmount >= 0;

  return (
    <section className="relative pt-2 pb-1">
      {/* Halo ambiental ultra-sutil detrás del KPI principal */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-6 -left-8 w-64 h-32 rounded-full blur-3xl transition-colors duration-500 ${
          isPositive ? "bg-emerald-400/[0.04]" : "bg-rose-400/[0.04]"
        }`}
      />

      <div className="relative">
        {/* Etiqueta sutil */}
        <div className="text-[11px] font-mono tracking-wider uppercase text-zinc-400 mb-1">
          {profitLabel}
        </div>

        {/* Cifra Héroe de Beneficio Real */}
        <div className="flex items-baseline gap-3 flex-wrap">
          <h2
            className={`text-3xl sm:text-4xl font-bold font-mono tracking-tight tabular-nums ${
              isPositive ? "text-profit" : "text-loss"
            }`}
          >
            <AnimatedNumber value={realProfit} format={(n) => formatEur(n, true)} />
          </h2>
          <span
            className={`text-sm sm:text-base font-semibold font-mono tabular-nums ${
              isPositive ? "text-profit/90" : "text-loss/90"
            }`}
          >
            <AnimatedNumber value={realProfitPct} format={(n) => formatPct(n, true)} />
          </span>
        </div>

        {/* Cápsula diaria estilizada */}
        <div className="mt-2 flex items-center gap-2">
          <div className="inline-flex items-center gap-1 font-mono px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] transition-colors">
            {dailyAmount == null ? null : isDailyPositive ? (
              <ArrowUpRight className="w-3 h-3 text-emerald-400 shrink-0" />
            ) : (
              <ArrowDownRight className="w-3 h-3 text-rose-400 shrink-0" />
            )}
            <span
              className={`font-semibold tabular-nums ${
                dailyAmount == null ? "text-zinc-400" : isDailyPositive ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {dailyAmount == null || dailyPct == null ? "N/D" : `${formatEur(dailyAmount, true)} (${formatPct(dailyPct, true)})`}
            </span>
            <span className="text-zinc-400 text-[10px]">hoy</span>
          </div>
        </div>

        {/* Bloque limpio de Valor Cartera, Aportación Total y Liquidez libre */}
        <div className="grid grid-cols-3 gap-3 sm:gap-5 mt-3 pt-3 border-t border-white/[0.06] max-w-md font-mono">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-0.5 truncate">
              Valor Cartera
            </div>
            <div className="text-sm sm:text-lg font-bold text-zinc-100 tabular-nums truncate">
              <AnimatedNumber value={totalValue} format={(n) => formatEur(n)} />
            </div>
          </div>

          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-zinc-400 mb-0.5 truncate">
              {investedLabel}
            </div>
            <div className="text-sm sm:text-lg font-bold text-zinc-300 tabular-nums truncate">
              <AnimatedNumber value={totalInvested} format={(n) => formatEur(n)} />
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-400 mb-0.5">
              <span className="truncate">Liquidez</span>
              {canEditRevolutCash && (
                <button
                  type="button"
                  onClick={() => setIsCashModalOpen(true)}
                  aria-label="Ajustar liquidez libre de Revolut"
                  title="Ajustar efectivo sin invertir en Revolut"
                  className="inline-flex items-center justify-center w-4 h-4 rounded text-zinc-500 hover:text-sky-300 hover:bg-white/[0.06] transition-colors shrink-0"
                >
                  <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div
              className={`text-sm sm:text-lg font-bold tabular-nums truncate ${
                freeCash > 0 ? "text-sky-300" : "text-zinc-500"
              }`}
            >
              <AnimatedNumber value={freeCash} format={(n) => formatEur(n)} />
            </div>
          </div>
        </div>
      </div>

      {/* Mini-modal para ajustar efectivo libre de Revolut */}
      {isCashModalOpen && (
        <ModalPortal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Ajustar liquidez libre de Revolut"
            className="fixed inset-0 z-[120] h-[100dvh] flex items-center justify-center pt-[max(16px,env(safe-area-inset-top))] pb-[max(12px,env(safe-area-inset-bottom))] px-4 bg-black/75 backdrop-blur-sm"
            onClick={() => setIsCashModalOpen(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#0e131f] p-4 shadow-2xl space-y-3.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-white/[0.07]">
                <div>
                  <h3 className="text-sm font-semibold text-white">Liquidez libre · Revolut</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                    Efectivo sin invertir en tu cuenta de inversión de Revolut (ej. tras vender una acción).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCashModalOpen(false)}
                  aria-label="Cerrar ajuste de liquidez"
                  className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveRevolutCash} className="space-y-3">
                <div>
                  <label htmlFor="revolut-free-cash-input" className="block text-[10px] font-mono uppercase tracking-wider text-zinc-400 mb-1">
                    Saldo en efectivo (EUR)
                  </label>
                  <input
                    id="revolut-free-cash-input"
                    type="text"
                    inputMode="decimal"
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl border border-white/[0.12] bg-white/[0.03] px-3 py-2 text-sm font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-400/50"
                  />
                  {revCash && (
                    <p className="text-[10.5px] font-mono text-zinc-500 mt-1.5">
                      Cálculo automático por histórico: <span className="text-zinc-300">{formatEur(revCash.autoAmount)}</span>
                      {revCash.source === "manual" ? " · (ajuste manual activo)" : ""}
                    </p>
                  )}
                </div>

                {cashError && (
                  <p role="alert" className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
                    {cashError}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  {revCash?.source === "manual" ? (
                    <button
                      type="button"
                      disabled={savingCash}
                      onClick={handleResetRevolutCash}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] text-[11px] font-mono text-zinc-300 transition-colors disabled:opacity-40"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Automático</span>
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="submit"
                    disabled={savingCash}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-sky-400/30 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-mono text-sky-100 font-semibold transition-colors disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{savingCash ? "Guardando..." : "Guardar"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </ModalPortal>
      )}
    </section>
  );
}
