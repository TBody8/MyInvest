"use client";

import ModalPortal from "@/components/ui/ModalPortal";

import { useState, useMemo, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  X,
  Scale,
  Copy,
  Check,
  ShieldCheck,
  Sparkles,
  Info,
  ChevronDown,
  ChevronUp,
  Droplets,
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
} from "lucide-react";
import { T212Position } from "@/types/trading212";
import { formatEur, cleanTicker, isETF } from "@/lib/utils";
import MotionPanel from "@/components/ui/MotionPanel";
import type { OpportunitySignal } from "@/app/api/portfolio/opportunity-signals/route";

interface RebalanceDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  positions: T212Position[];
}

type RebalanceMode = "cash_in" | "strict";
type BagType = "suelo" | "conviccion" | "tactica";

const STORAGE_KEY = "portfolio_target_weights_v2";

export default function RebalanceDrawer({ isOpen, onClose, positions }: RebalanceDrawerProps) {
  const [mode, setMode] = useState<RebalanceMode>("cash_in");
  const [depositAmount, setDepositAmount] = useState<number>(300);
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [isTimingFilterActive, setIsTimingFilterActive] = useState<boolean>(true);
  const [expandedDetailsTicker, setExpandedDetailsTicker] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
    };
  }, []);

  // Bloqueo de scroll y tecla ESC
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, onClose]);

  const validPositions = useMemo(() => {
    return (positions || []).filter((p) => p && (p.currentValue || 0) > 0);
  }, [positions]);

  const totalPortfolioValue = useMemo(() => {
    return validPositions.reduce((acc, p) => acc + (p.currentValue || 0), 0);
  }, [validPositions]);

  // Cargar clasificación de bolsas personalizada del usuario en el Mapa
  const userClassifications = useMemo<Record<string, "suelo" | "largo_plazo" | "tactica">>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem("custom_asset_classification_v1");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  }, [isOpen]);

  // Determinar la bolsa de cada posición según el Mapa
  const getAssetBag = (pos: T212Position): BagType => {
    const clean = cleanTicker(pos.ticker).toUpperCase();
    const userChoice = userClassifications[clean];
    if (userChoice === "suelo") return "suelo";
    if (isETF(pos)) return "suelo";
    if (userChoice === "tactica") return "tactica";
    if (userChoice === "largo_plazo") return "conviccion";

    // Defaults alineados con PortfolioMapTab
    const defaultTactical = ["CVX", "LLY", "VST"];
    if (defaultTactical.includes(clean)) return "tactica";
    return "conviccion";
  };

  // Consultar señales cuantitativas de oportunidad (Timing Engine)
  const tickersQueryList = useMemo(() => {
    return validPositions.map((p) => cleanTicker(p.ticker)).join(",");
  }, [validPositions]);

  const { data: timingData, isFetching: isFetchingTiming } = useQuery<{ signals: Record<string, OpportunitySignal> }>({
    queryKey: ["opportunity-signals", tickersQueryList],
    queryFn: async () => {
      if (!tickersQueryList) return { signals: {} };
      const res = await fetch(`/api/portfolio/opportunity-signals?tickers=${encodeURIComponent(tickersQueryList)}`);
      if (!res.ok) return { signals: {} };
      return res.json();
    },
    enabled: isOpen && validPositions.length > 0,
    staleTime: 60 * 60 * 1000,
  });

  const signals = timingData?.signals || {};

  // Inicializar o cargar pesos objetivos guardados
  useEffect(() => {
    if (validPositions.length === 0 || totalPortfolioValue <= 0) return;

    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          const currentTickers = new Set(validPositions.map((p) => cleanTicker(p.ticker)));
          const savedTickers = Object.keys(parsed);
          if (savedTickers.some((t) => currentTickers.has(t))) {
            setTargets(parsed);
            return;
          }
        }
      } catch (e) {
        console.warn("Error cargando pesos guardados:", e);
      }
    }

    // Default por Criterio Fitintrade: 65% Suelo, 25% Convicción, 10% Táctica
    applyPreset("fitintrade");
  }, [validPositions, totalPortfolioValue]);

  const updateTarget = (ticker: string, value: number) => {
    const updated = { ...targets, [ticker]: Math.max(0, Math.min(100, value)) };
    setTargets(updated);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch { }
    }
  };

  const totalTargetPct = useMemo(() => {
    return validPositions.reduce((acc, pos) => {
      const ticker = cleanTicker(pos.ticker);
      return acc + (targets[ticker] ?? 0);
    }, 0);
  }, [validPositions, targets]);

  // Aplicar Presets Estructurales
  const applyPreset = (preset: "fitintrade" | "current" | "equal") => {
    if (validPositions.length === 0) return;
    const newTargets: Record<string, number> = {};

    if (preset === "current") {
      validPositions.forEach((p) => {
        const ticker = cleanTicker(p.ticker);
        const pct = ((p.currentValue || 0) / totalPortfolioValue) * 100;
        newTargets[ticker] = Math.round(pct * 10) / 10;
      });
    } else if (preset === "equal") {
      const share = Math.round((100 / validPositions.length) * 10) / 10;
      validPositions.forEach((p) => {
        newTargets[cleanTicker(p.ticker)] = share;
      });
    } else if (preset === "fitintrade") {
      // 65% Suelo (repartido entre ETFs), 25% Convicción, 10% Táctica
      const sueloList = validPositions.filter((p) => getAssetBag(p) === "suelo");
      const convList = validPositions.filter((p) => getAssetBag(p) === "conviccion");
      const tacList = validPositions.filter((p) => getAssetBag(p) === "tactica");

      const sueloShare = sueloList.length > 0 ? 65 / sueloList.length : 0;
      const convShare = convList.length > 0 ? Math.min(10, 25 / convList.length) : 0;
      const tacShare = tacList.length > 0 ? 10 / tacList.length : 0;

      sueloList.forEach((p) => (newTargets[cleanTicker(p.ticker)] = Math.round(sueloShare * 10) / 10));
      convList.forEach((p) => (newTargets[cleanTicker(p.ticker)] = Math.round(convShare * 10) / 10));
      tacList.forEach((p) => (newTargets[cleanTicker(p.ticker)] = Math.round(tacShare * 10) / 10));
    }

    setTargets(newTargets);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newTargets));
      } catch { }
    }
  };

  // Cálculo matemático del rebalanceo con Filtro Inteligente de Timing
  const analysis = useMemo(() => {
    const totalCurrentVal = totalPortfolioValue;
    const effectiveDeposit = Math.max(0, depositAmount || 0);
    const newTotalVal = totalCurrentVal + effectiveDeposit;
    // Targets are absolute portfolio weights. A total below 100% means
    // intentionally held cash; normalize only an over-allocated plan.
    const scale = totalTargetPct > 100 ? 100 / totalTargetPct : 1;

    let items = validPositions.map((pos) => {
      const ticker = cleanTicker(pos.ticker);
      const bag = getAssetBag(pos);
      const curVal = pos.currentValue || 0;
      const curPct = totalCurrentVal > 0 ? (curVal / totalCurrentVal) * 100 : 0;
      const rawTargetPct = targets[ticker] ?? 0;
       const targetPct = rawTargetPct * scale;
      const drift = curPct - targetPct;

      const targetVal = (targetPct / 100) * newTotalVal;
      const shortfall = targetVal - curVal;

      const opp = signals[ticker] || {
        ticker,
        isEtf: bag === "suelo",
        signal: bag === "suelo" ? "buy" : "hold",
        score: bag === "suelo" ? 85 : 50,
        label: bag === "suelo" ? "DCA Sistemático" : "HOLD (Sin señal)",
        badgeColor: bag === "suelo" ? "sky" : "amber",
        metrics: {},
        reason: bag === "suelo" ? "Inversión sistemática pasiva en Suelo" : "Esperando confirmación de oportunidad",
      };

      // Si el filtro de timing está activo:
      // ETFs siempre son elegibles. Acciones individuales SOLO si opp.signal === 'buy'
      const isEligibleForCash = !isTimingFilterActive || bag === "suelo" || opp.signal === "buy";

      return {
        ticker,
        name: pos.name || ticker,
        bag,
        isEtf: bag === "suelo",
        currentValue: curVal,
        currentPct: curPct,
        targetPct: rawTargetPct,
        normalizedTargetPct: targetPct,
        drift,
        shortfall,
        isEligibleForCash,
        opportunity: opp,
        proposedOrder: 0,
        blockedByTiming: !isEligibleForCash && shortfall > 0,
        finalValue: curVal,
        finalPct: curPct,
      };
    });

    let assignedCash = 0;

    if (mode === "cash_in") {
      // Prioridad 1: Activos elegibles con déficit positivo
      const eligibleUnderweights = items.filter((it) => it.isEligibleForCash && it.shortfall > 0);
      const totalEligibleShortfall = eligibleUnderweights.reduce((acc, it) => acc + it.shortfall, 0);

      if (totalEligibleShortfall > 0 && effectiveDeposit > 0) {
        const allocatable = Math.min(effectiveDeposit, totalEligibleShortfall);
        items = items.map((it) => {
          if (!it.isEligibleForCash || it.shortfall <= 0) {
            return {
              ...it,
              proposedOrder: 0,
              finalValue: it.currentValue,
              finalPct: (it.currentValue / newTotalVal) * 100,
            };
          }

          // Asignación de capital
          const rawOrder = (it.shortfall / totalEligibleShortfall) * allocatable;
          const order = Math.round(rawOrder * 100) / 100;
          assignedCash += order;
          const finalVal = it.currentValue + order;
          return {
            ...it,
            proposedOrder: order,
            finalValue: finalVal,
            finalPct: (finalVal / newTotalVal) * 100,
          };
        });
      }
    } else {
      // Modo Estricto
      items = items.map((it) => {
        const order = Math.round(it.shortfall * 100) / 100;
        if (order > 0) assignedCash += order;
        const finalVal = it.currentValue + order;
        return {
          ...it,
          proposedOrder: order,
          finalValue: finalVal,
          finalPct: (finalVal / newTotalVal) * 100,
        };
      });
    }

    // Dinero reservado a parte en liquidez (pólvora seca)
    const reservedLiquidity = Math.max(0, Math.round((effectiveDeposit - assignedCash) * 100) / 100);

    // Métricas por bolsa
    const sueloVal = items.filter((it) => it.bag === "suelo").reduce((acc, it) => acc + it.currentValue, 0);
    const convVal = items.filter((it) => it.bag === "conviccion").reduce((acc, it) => acc + it.currentValue, 0);
    const tacVal = items.filter((it) => it.bag === "tactica").reduce((acc, it) => acc + it.currentValue, 0);

    const sueloPct = totalCurrentVal > 0 ? (sueloVal / totalCurrentVal) * 100 : 0;
    const convPct = totalCurrentVal > 0 ? (convVal / totalCurrentVal) * 100 : 0;
    const tacPct = totalCurrentVal > 0 ? (tacVal / totalCurrentVal) * 100 : 0;

    const maxDrift = Math.max(...items.map((it) => Math.abs(it.drift)), 0);

    return {
      items,
      sueloPct,
      convPct,
      tacPct,
      maxDrift,
      assignedCash,
      reservedLiquidity,
      newTotalVal,
    };
  }, [validPositions, totalPortfolioValue, targets, depositAmount, mode, totalTargetPct, signals, isTimingFilterActive]);

  const handleCopy = async () => {
    const buyOrders = analysis.items
      .filter((it) => it.proposedOrder >= 1)
      .map((it) => `• ${it.ticker}: Comprar ${formatEur(it.proposedOrder)} (${it.opportunity.label})`)
      .join("\n");

    const liquidityNote =
      analysis.reservedLiquidity > 0.5
        ? `\nLiquidez Reservada (Pólvora Seca): ${formatEur(analysis.reservedLiquidity)} (Acciones en HOLD/espera)`
        : "";

    const header = `Plan de Rebalanceo Inteligente (${formatEur(depositAmount)} aportados):\n`;
    const fullText = `${header}${buyOrders || "Sin compras necesarias: mantener cartera."}${liquidityNote}`;

    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
      copyTimeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API no disponible o bloqueada por permisos del navegador
    }
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-[120] h-[100dvh] flex flex-col justify-end sm:justify-center sm:items-center pt-[max(20px,calc(env(safe-area-inset-top)+12px))] sm:p-4 bg-black/85 backdrop-blur-md overflow-hidden"
        onClick={onClose}
      >
        <MotionPanel variant="sheet" className="w-full max-w-5xl max-h-full flex flex-col">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Rebalanceador Inteligente de Cartera"
            className="w-full h-full max-h-full sm:h-auto sm:max-h-[90dvh] bg-[#080b11] border border-white/10 rounded-t-2xl sm:rounded-2xl flex flex-col shadow-2xl overflow-hidden font-mono text-xs text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Píldora de agarre táctil en móvil */}
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto my-1.5 sm:hidden shrink-0" />

        {/* Zona Superior Fija (Header + Estrategia + Interruptor de Timing) */}
        <div className="p-3 sm:p-5 pb-2.5 sm:pb-3 border-b border-white/[0.08] space-y-2.5 shrink-0 bg-[#080b11]/95 backdrop-blur-sm z-10">
          {/* 1. Cabecera */}
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-0.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="w-7 h-7 rounded-lg bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-400 shrink-0">
                  <Scale className="w-3.5 h-3.5" />
                </div>
                <h2 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  Rebalanceador Inteligente de Cartera
                </h2>
                <span className="px-1.5 py-0.5 rounded text-[9px] bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-bold hidden sm:inline-block">
                  ALGORITMO FITINTRADE
                </span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-zinc-400 font-sans line-clamp-1">
                Prioriza El Suelo, protege con timing cuantitativo y reserva liquidez para caídas.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar rebalanceador"
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
              title="Cerrar (Esc)"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* 2. Control de Estrategia, Modo e Interruptor de Timing */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-xl bg-white/[0.02] border border-white/[0.06]">
            {/* Interruptor del Filtro Inteligente de Timing */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setIsTimingFilterActive(!isTimingFilterActive)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${isTimingFilterActive
                  ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                  : "bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                  }`}
                title="Evalúa RSI, analistas y momento de entrada antes de asignar"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isTimingFilterActive ? "text-emerald-400" : "text-zinc-500"}`} />
                <span>Filtro de Timing: {isTimingFilterActive ? "ACTIVO" : "INACTIVO"}</span>
              </button>

              {isFetchingTiming && (
                <span className="text-[10px] text-sky-400 flex items-center gap-1 animate-pulse">
                  Analizando mercado…
                </span>
              )}
            </div>

            {/* Presets de Cartera */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] text-zinc-500 hidden sm:inline">Estrategia:</span>
              <button
                type="button"
                onClick={() => applyPreset("fitintrade")}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/20 text-[10px] text-sky-300 font-bold transition-colors"
                title="65% Suelo / 25% Convicción / 10% Táctica"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Fitintrade (65/25/10)</span>
              </button>
              <button
                onClick={() => applyPreset("current")}
                className="px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[10px] text-zinc-300 transition-colors"
              >
                Ponderación Actual
              </button>
              <button
                onClick={() => applyPreset("equal")}
                className="px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-[10px] text-zinc-300 transition-colors"
              >
                Equiponderado
              </button>
            </div>
          </div>
        </div>

        {/* Cuerpo Desplazable con Momentum Touch (KPIs + Lista de Activos + Guía) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 sm:p-5 space-y-3 sm:space-y-4 pb-24 sm:pb-8">
          {/* 3. Métricas de Bolsas y Tarjeta Especial de Liquidez Reservada */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            {/* Aportación */}
            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-1">
              <span className="text-[10px] text-zinc-500 block">Aportación Mes</span>
              <div className="flex items-center gap-1">
                <span className="text-zinc-400 font-bold">€</span>
                <input
                  type="number"
                  aria-label="Aportación mensual en euros"
                  min="0"
                  step="50"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="w-full bg-white/[0.04] border border-white/[0.08] rounded px-2 py-0.5 text-xs text-white font-bold focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <span className="text-[9px] text-zinc-500">Capital fresco</span>
            </div>

            {/* El Suelo */}
            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
              <span className="text-[10px] text-sky-400 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>El Suelo (ETFs)</span>
              </span>
              <strong className="text-xs sm:text-sm font-bold text-white block">
                {analysis.sueloPct.toFixed(1)}% <span className="text-[10px] text-zinc-500 font-normal">/ Meta 65%</span>
              </strong>
              <span className="text-[9px] text-zinc-500 inline-flex items-center gap-1">
                {analysis.sueloPct >= 60 ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    <span>En Rango Óptimo</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3 text-amber-400" />
                    <span>Requiere Apuntalar</span>
                  </>
                )}
              </span>
            </div>

            {/* Capital Asignado */}
            <div className="p-2 sm:p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.06] space-y-0.5">
              <span className="text-[10px] text-emerald-400 block">Asignado a Compras</span>
              <strong className="text-xs sm:text-sm font-bold text-emerald-400 block">
                {formatEur(analysis.assignedCash)}
              </strong>
              <span className="text-[9px] text-zinc-500">En activos con señal BUY</span>
            </div>

            {/* Liquidez en Reserva (Pólvora Seca) */}
            <div className={`p-2 sm:p-2.5 rounded-xl border space-y-0.5 ${analysis.reservedLiquidity > 0
              ? "bg-amber-500/[0.06] border-amber-500/30"
              : "bg-white/[0.02] border-white/[0.06]"
              }`}>
              <span className="text-[10px] text-amber-300 flex items-center gap-1">
                <Droplets className="w-3 h-3 text-amber-400" />
                <span>Pólvora Seca (Liquidez)</span>
              </span>
              <strong className="text-xs sm:text-sm font-bold text-amber-300 block">
                {formatEur(analysis.reservedLiquidity)}
              </strong>
              <span className="text-[9px] text-zinc-400">
                {analysis.reservedLiquidity > 0 ? "Reservado (esperar dip)" : "100% invertido"}
              </span>
            </div>
          </div>

          {/* 4. Tabla Agrupada con Desglose Mobile-First */}
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.01]">
            <div className="p-2.5 bg-white/[0.02] border-b border-white/[0.06] flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-white text-[11px]">
                  Propuesta de Inversión y Diagnóstico de Oportunidad
                </span>
              </div>

              <button
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-sky-300 text-[10px] font-bold transition-colors"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? "¡Copiado!" : "Copiar Órdenes"}</span>
              </button>
            </div>

            {/* Lista de Activos Mobile-First */}
            <div className="divide-y divide-white/[0.04]">
              {analysis.items.map((it) => {
                const opp = it.opportunity;
                const isExpanded = expandedDetailsTicker === it.ticker;
                const isBuy = it.proposedOrder >= 0.5;

                return (
                  <div key={it.ticker} className="p-2.5 sm:p-3 hover:bg-white/[0.02] transition-colors">
                    {/* Fila Principal de la Posición */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {/* Ticker, Nombre y Bolsa */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <strong className="text-xs font-bold text-white">{it.ticker}</strong>
                          <span className="text-[10px] text-zinc-500 truncate max-w-[120px] sm:max-w-none">
                            {it.name}
                          </span>

                          {/* Tag de Bolsa del Mapa */}
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider ${it.bag === "suelo"
                              ? "bg-sky-500/10 text-sky-300 border border-sky-500/20"
                              : it.bag === "conviccion"
                                ? "bg-indigo-500/10 text-indigo-300 border border-indigo-500/20"
                                : "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                              }`}
                          >
                            {it.bag === "suelo" ? "Suelo" : it.bag === "conviccion" ? "Convicción" : "Táctica"}
                          </span>
                        </div>

                        {/* Métricas secundarias */}
                        <div className="flex items-center gap-2 text-[10px] text-zinc-400 pt-0.5">
                          <span>Actual: {formatEur(it.currentValue)} ({it.currentPct.toFixed(1)}%)</span>
                          <span>·</span>
                          <span className="text-zinc-500">Obj:</span>
                          <input
                            type="number"
                            aria-label={`Peso objetivo para ${it.ticker} en porcentaje`}
                            min="0"
                            max="100"
                            step="1"
                            value={it.targetPct}
                            onChange={(e) => updateTarget(it.ticker, parseFloat(e.target.value) || 0)}
                            className="w-10 bg-white/[0.04] border border-white/[0.08] rounded px-1 text-right text-[10px] font-bold text-white"
                          />
                          <span className="text-[9px] text-zinc-500">%</span>
                        </div>
                      </div>

                      {/* Semáforo de Timing y Orden Propuesta */}
                      <div className="flex items-center gap-2 shrink-0">
                        {/* Badge Táctil de Oportunidad (al tocar en móvil se expande el análisis) */}
                        <button
                          type="button"
                          onClick={() => setExpandedDetailsTicker(isExpanded ? null : it.ticker)}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition-[background-color,border-color,color,transform] active:scale-95 ${opp.badgeColor === "emerald"
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                            : opp.badgeColor === "amber"
                              ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                              : opp.badgeColor === "sky"
                                ? "bg-sky-500/10 border-sky-500/30 text-sky-300"
                                : "bg-rose-500/10 border-rose-500/30 text-rose-400"
                            }`}
                          title="Toca para ver razones cuantitativas de timing"
                        >
                          <span>{opp.label}</span>
                          {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>

                        {/* Orden Sugerida */}
                        <div className="text-right min-w-[90px]">
                          {isBuy ? (
                            <span className="px-2 py-1 rounded font-bold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 block text-center">
                              +{formatEur(it.proposedOrder)}
                            </span>
                          ) : it.blockedByTiming ? (
                            <span className="text-[10px] text-amber-400 block font-medium">
                              0.00 € (Espera)
                            </span>
                          ) : (
                            <span className="text-[10px] text-zinc-500 block">
                              MANTENER
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Panel Desplegable de Razones Cuantitativas (Optimizado para móvil) */}
                    {isExpanded && (
                      <MotionPanel variant="dropdown" className="mt-2.5 p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[11px] space-y-2">
                        <div className="flex items-center justify-between text-zinc-300 font-bold border-b border-white/[0.06] pb-1">
                          <span className="flex items-center gap-1.5 text-sky-300">
                            <Info className="w-3.5 h-3.5" />
                            <span>Diagnóstico de Oportunidad de Entrada ({it.ticker})</span>
                          </span>
                          <span className="text-[10px] text-zinc-400 font-normal">
                            Puntuación: <strong className="text-white">{opp.score}/100</strong>
                          </span>
                        </div>

                        <p className="text-[11px] text-zinc-300 leading-relaxed font-sans">
                          {opp.reason}
                        </p>

                        {!it.isEtf && opp.metrics && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1 text-[10px]">
                            <div className="p-1.5 rounded bg-black/40 border border-white/[0.04]">
                              <span className="text-zinc-500 block">RSI (14d)</span>
                              <strong className="text-white">
                                {opp.metrics.rsi !== undefined ? opp.metrics.rsi : "N/D"}
                              </strong>
                              <span className="text-[9px] text-zinc-500 block">
                                {opp.metrics.rsi && opp.metrics.rsi > 68 ? "Sobrecomprado" : "Zona Sostenible"}
                              </span>
                            </div>

                            <div className="p-1.5 rounded bg-black/40 border border-white/[0.04]">
                              <span className="text-zinc-500 block">Wall Street</span>
                              <strong className="text-emerald-400 uppercase">
                                {opp.metrics.recommendation || "N/D"}
                              </strong>
                              <span className="text-[9px] text-zinc-500 block">Consenso</span>
                            </div>

                            <div className="p-1.5 rounded bg-black/40 border border-white/[0.04]">
                              <span className="text-zinc-500 block">Potencial Alcista</span>
                              <strong className="text-sky-300">
                                {opp.metrics.upside !== null && opp.metrics.upside !== undefined
                                  ? `${opp.metrics.upside > 0 ? "+" : ""}${opp.metrics.upside}%`
                                  : "N/D"}
                              </strong>
                              <span className="text-[9px] text-zinc-500 block">Precio Objetivo</span>
                            </div>

                            <div className="p-1.5 rounded bg-black/40 border border-white/[0.04]">
                              <span className="text-zinc-500 block">Directivos / Smart</span>
                              <strong className="text-zinc-200">
                                {opp.metrics.insiderTrend || "Neutral"}
                              </strong>
                              <span className="text-[9px] text-zinc-500 block">Form 4</span>
                            </div>
                          </div>
                        )}
                      </MotionPanel>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5. Guía de Ejecución */}
          <div className="p-2.5 sm:p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] text-[10px] text-zinc-400 leading-relaxed space-y-1">
            <p className="flex items-start gap-2">
              <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Regla de Preservación de Capital</strong>: Las acciones satélite en <strong>HOLD</strong> no
                reciben aportaciones para no perseguir precios altos sin descuento. El dinero no gastado ({formatEur(analysis.reservedLiquidity)})
                se conserva como <strong>Pólvora Seca</strong> en tu liquidez para aprovechar futuros pullbacks.
              </span>
            </p>
          </div>
        </div>
          </div>
        </MotionPanel>
      </div>
    </ModalPortal>
  );
}
