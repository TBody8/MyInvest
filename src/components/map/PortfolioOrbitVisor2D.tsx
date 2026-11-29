"use client";

import React, { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { T212Position } from "@/types/trading212";
import { formatEur, cleanTicker } from "@/lib/utils";
import { positionCapital } from "@/lib/capitalWeight";
import { packOrbit } from "@/lib/orbitLayout";
import MotionPanel from "@/components/ui/MotionPanel";
import {
  ShieldCheck,
  Zap,
  Target,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  ArrowRight,
  AlertCircle,
} from "lucide-react";

interface NodeData {
  pos?: T212Position;
  ticker: string;
  name: string;
  val: number;
  weight: number;
  bag: "suelo" | "conviccion" | "tactica" | "unclassified";
  x: number;
  y: number;
  r: number;
  isNearLimit?: boolean;
  isOverLimit?: boolean;
  isSimulatedReceiver?: boolean;
  simulatedDelta?: number;
  isTacticalReserve?: boolean;
}

interface PortfolioOrbitVisor2DProps {
  positions: T212Position[];
  totalCapital: number;
  sueloPositions: T212Position[];
  conviccionPositions: T212Position[];
  tacticaPositions: T212Position[];
  unclassifiedPositions: T212Position[];
  largoPlazoTotal: number;
  tacticaTotal: number;
  sueloTotal: number;
  conviccionTotal: number;
  simulationAmount?: number;
  onReassignAsset: (ticker: string, type: "suelo" | "largo_plazo" | "tactica") => void;
  onSelectAsset?: (pos: T212Position) => void;
}

export default function PortfolioOrbitVisor2D({
  positions = [],
  totalCapital = 0,
  sueloPositions = [],
  conviccionPositions = [],
  tacticaPositions = [],
  unclassifiedPositions = [],
  largoPlazoTotal,
  tacticaTotal,
  sueloTotal,
  conviccionTotal,
  simulationAmount = 0,
  onReassignAsset,
  onSelectAsset,
}: PortfolioOrbitVisor2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Estados de navegación 2D (Pan & Zoom)
  const [viewTransform, setViewTransform] = useState<{ x: number; y: number; zoom: number }>({
    x: 0,
    y: 0,
    zoom: 1.0,
  });
  const [isDraggingState, setIsDraggingState] = useState<boolean>(false);

  const [selectedNode, setSelectedNode] = useState<NodeData | null>(null);
  const [savedAllocations, setSavedAllocations] = useState<Array<{ ticker: string; type?: string; percentage: number }>>([]);

  useEffect(() => {
    try {
      const cached = JSON.parse(localStorage.getItem("ai_dca_advisor_fitintrade_cache") || "null");
      const allocations = cached?.recommendation?.allocations;
      setSavedAllocations(
        Array.isArray(allocations)
          ? allocations.filter(
              (a) =>
                typeof a.ticker === "string" &&
                Number.isFinite(a.percentage) &&
                a.percentage >= 0 &&
                a.percentage <= 100
            )
          : []
      );
    } catch {
      setSavedAllocations([]);
    }
  }, [simulationAmount]);

  // Cierre con Escape del modal focal
  useEffect(() => {
    if (!selectedNode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedNode(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedNode]);

  // Arrastre con ratón / cursor
  const isDraggingRef = useRef<boolean>(false);
  const dragStart = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const initialTransform = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Gestos táctiles móviles (Pan 1 dedo, Pinch 2 dedos)
  const touchState = useRef<{
    mode: "none" | "pan" | "pinch";
    startX: number;
    startY: number;
    initialX: number;
    initialY: number;
    initialDistance: number;
    initialZoom: number;
  }>({
    mode: "none",
    startX: 0,
    startY: 0,
    initialX: 0,
    initialY: 0,
    initialDistance: 0,
    initialZoom: 1.0,
  });

  // Centrado de vista
  const handleResetView = useCallback(() => {
    setViewTransform({ x: 0, y: 0, zoom: 1.0 });
    setSelectedNode(null);
  }, []);

  const handleZoom = useCallback((delta: number) => {
    setViewTransform((prev) => ({
      ...prev,
      zoom: Math.max(0.6, Math.min(2.5, Number((prev.zoom + delta).toFixed(2)))),
    }));
  }, []);

  // Listener wheel no pasivo para hacer zoom fluido sin hacer scroll de página
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomDelta = e.deltaY < 0 ? 0.08 : -0.08;
      handleZoom(zoomDelta);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [handleZoom]);

  const handleCloseSelected = useCallback(() => {
    setSelectedNode(null);
  }, []);

  // CÁLCULO DINÁMICO DEL REPARTO SIMULADO (CERO VALORES HARDCODEADOS)
  const simulatedAllocation = useMemo<Record<string, number>>(() => {
    if (simulationAmount <= 0) return {};

    // 1. Si existe recomendación real guardada del Asistente IA, usar los activos recomendados
    if (savedAllocations.length) {
      const mapping: Record<string, number> = {};
      savedAllocations.forEach((a) => {
        const ticker =
          a.type === "POLVORA_SECA" || a.ticker === "CASH"
            ? "RESERVA_TACTICA"
            : cleanTicker(a.ticker).toUpperCase();
        mapping[ticker] = Math.round((a.percentage / 100) * simulationAmount);
      });
      if (!mapping.RESERVA_TACTICA) mapping.RESERVA_TACTICA = Math.round(simulationAmount * 0.2);
      return mapping;
    }

    // 2. Si no hay análisis de IA previo, calcular dinámicamente por déficit de peso:
    let targetSueloTicker = "IUSQ";
    if (sueloPositions.length > 0) {
      const sortedSuelo = [...sueloPositions].sort((a, b) => positionCapital(a) - positionCapital(b));
      targetSueloTicker = cleanTicker(sortedSuelo[0].ticker).toUpperCase();
    }

    let targetConvTicker = "AVGO";
    if (conviccionPositions.length > 0) {
      const sortedConv = [...conviccionPositions].sort((a, b) => positionCapital(a) - positionCapital(b));
      targetConvTicker = cleanTicker(sortedConv[0].ticker).toUpperCase();
    }

    return {
      [targetSueloTicker]: Math.round(simulationAmount * 0.6),
      [targetConvTicker]: Math.round(simulationAmount * 0.2),
      RESERVA_TACTICA: Math.round(simulationAmount * 0.2),
    };
  }, [simulationAmount, sueloPositions, conviccionPositions, savedAllocations]);

  // Canvas and orbital boundaries grow with the number and size of holdings.
  const layout = useMemo(() => {
    const result: NodeData[] = [];
    const effTotal = totalCapital;

    const calcRadius = (val: number) => {
      return Math.max(32, Math.min(54, Math.round(20 + Math.sqrt(val) * 1.75)));
    };

    sueloPositions.forEach((pos) => {
      const clean = cleanTicker(pos.ticker);
      const baseVal = positionCapital(pos);
      const simDelta = simulatedAllocation[clean.toUpperCase()] || 0;
      const val = baseVal + simDelta;
      const weight = effTotal > 0 ? Number(((val / effTotal) * 100).toFixed(1)) : 0;

      result.push({
        pos,
        ticker: clean,
        name: pos.name || clean,
        val: baseVal,
        weight,
        bag: "suelo",
        x: 0,
        y: 0,
        r: calcRadius(val),
        isSimulatedReceiver: simDelta > 0,
        simulatedDelta: simDelta,
      });
    });

    conviccionPositions.forEach((pos) => {
      const clean = cleanTicker(pos.ticker);
      const baseVal = positionCapital(pos);
      const simDelta = simulatedAllocation[clean.toUpperCase()] || 0;
      const val = baseVal + simDelta;
      const weight = effTotal > 0 ? Number(((val / effTotal) * 100).toFixed(1)) : 0;

      result.push({
        pos,
        ticker: clean,
        name: pos.name || clean,
        val: baseVal,
        weight,
        bag: "conviccion",
        x: 0,
        y: 0,
        r: calcRadius(val),
        isNearLimit: weight >= 8.0 && weight <= 10.0,
        isOverLimit: weight > 10.0,
        isSimulatedReceiver: simDelta > 0,
        simulatedDelta: simDelta,
      });
    });

    tacticaPositions.forEach((pos) => {
      const clean = cleanTicker(pos.ticker);
      const baseVal = positionCapital(pos);
      const weight = effTotal > 0 ? Number(((baseVal / effTotal) * 100).toFixed(1)) : 0;

      result.push({
        pos,
        ticker: clean,
        name: pos.name || clean,
        val: baseVal,
        weight,
        bag: "tactica",
        x: 0,
        y: 0,
        r: calcRadius(baseVal),
      });
    });

    // 4. BURBUJA ESPECIAL EN PLATA: RESERVA TÁCTICA (Pólvora Seca / Liquidez para Swing)
    const simTacCash = simulatedAllocation["RESERVA_TACTICA"] || 0;
    if (simTacCash > 0) {
      result.push({
        ticker: "CASH",
        name: "Pólvora Seca (Liquidez Táctica)",
        val: simTacCash,
        weight: effTotal > 0 ? Number(((simTacCash / effTotal) * 100).toFixed(1)) : 0,
        bag: "tactica",
        x: 0,
        y: 0,
        r: Math.min(50, Math.max(26, Math.round(16 + Math.sqrt(simTacCash) * 2.2))),
        isSimulatedReceiver: true,
        simulatedDelta: simTacCash,
        isTacticalReserve: true,
      });
    }

    // 5. CLUSTER: ÓRBITA DE ENTRADA / NUEVAS POR CLASIFICAR
    unclassifiedPositions.forEach((pos) => {
      const clean = cleanTicker(pos.ticker);
      const val = positionCapital(pos);
      const weight = effTotal > 0 ? Number(((val / effTotal) * 100).toFixed(1)) : 0;
      result.push({
        pos,
        ticker: clean,
        name: pos.name || clean,
        val,
        weight,
        bag: "unclassified",
        x: 0,
        y: 0,
        r: calcRadius(val),
      });
    });

    // Consolidated portfolios may contain the same instrument at both brokers.
    const unique = new Map<string, NodeData>();
    for (const node of result) {
      const key = `${node.bag}:${node.ticker}`;
      const previous = unique.get(key);
      if (previous) {
        previous.val += node.val;
        const combined = previous.val + (previous.simulatedDelta || 0);
        previous.weight = effTotal > 0 ? Number(((combined / effTotal) * 100).toFixed(1)) : 0;
        previous.r = calcRadius(combined);
        previous.isNearLimit = previous.bag === "conviccion" && previous.weight >= 8 && previous.weight <= 10;
        previous.isOverLimit = previous.bag === "conviccion" && previous.weight > 10;
        if (previous.pos && node.pos) {
          const quantity = previous.pos.quantity + node.pos.quantity;
          const totalCost =
            (previous.pos.totalCost ?? previous.pos.averagePrice * previous.pos.quantity) +
            (node.pos.totalCost ?? node.pos.averagePrice * node.pos.quantity);
          const currentValue = (previous.pos.currentValue ?? 0) + (node.pos.currentValue ?? 0);
          previous.pos = {
            ...previous.pos,
            quantity,
            totalCost,
            currentValue,
            averagePrice: quantity > 0 ? totalCost / quantity : 0,
            ppl: currentValue - totalCost,
          };
        }
      } else {
        unique.set(key, { ...node });
      }
    }

    const groups = {
      suelo: [...unique.values()].filter((n) => n.bag === "suelo"),
      conviccion: [...unique.values()].filter((n) => n.bag === "conviccion"),
      tactica: [...unique.values()].filter((n) => n.bag === "tactica"),
      unclassified: [...unique.values()].filter((n) => n.bag === "unclassified"),
    };
    const packed = Object.fromEntries(
      Object.entries(groups).map(([bag, items]) => [bag, packOrbit(items)])
    ) as Record<keyof typeof groups, ReturnType<typeof packOrbit>>;

    const gap = 35;
    const sueloR = packed.suelo.radius;
    const convR = packed.conviccion.radius;
    const tacR = Math.max(110, packed.tactica.radius);
    const lpR = sueloR + convR + gap / 2 + 20;
    const lpRy = lpR * 0.92;
    const width = Math.max(
      lpR * 2 + tacR + Math.max(tacR, 180) + 112,
      groups.unclassified.length ? packed.unclassified.radius * 2 + 48 : 0
    );
    const occupiedWidth = lpR * 2 + 64 + tacR + Math.max(tacR, 180);
    const lpX = (width - occupiedWidth) / 2 + lpR;
    const tacX = lpX + lpR + 64 + tacR;
    const top = groups.unclassified.length ? packed.unclassified.radius * 2 + 112 : 100;
    const centerY = top + Math.max(lpRy, tacR);
    const tacY = centerY;
    const centers = {
      suelo: { x: lpX - convR - gap / 2, y: centerY },
      conviccion: { x: lpX + sueloR + gap / 2, y: centerY },
      tactica: { x: tacX, y: tacY },
      unclassified: { x: width / 2, y: packed.unclassified.radius + 64 },
    };

    for (const [bag, items] of Object.entries(groups)) {
      const key = bag as keyof typeof groups;
      items.forEach((node, i) => {
        node.x = centers[key].x + packed[key].points[i].x;
        node.y = centers[key].y + packed[key].points[i].y;
      });
    }

    return {
      nodes: [...unique.values()],
      centers,
      packed,
      lpX,
      lpR,
      lpRy,
      tacR,
      centerY,
      width,
      height: Math.max(centerY + lpRy, tacY + tacR) + 40,
    };
  }, [
    positions,
    sueloPositions,
    conviccionPositions,
    tacticaPositions,
    unclassifiedPositions,
    totalCapital,
    simulatedAllocation,
  ]);

  const { nodes } = layout;

  // Manejo de Pan 2D con ratón
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    isDraggingRef.current = true;
    setIsDraggingState(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    initialTransform.current = { x: viewTransform.x, y: viewTransform.y };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || !isDraggingRef.current) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setViewTransform((prev) => ({
      ...prev,
      x: initialTransform.current.x + dx,
      y: initialTransform.current.y + dy,
    }));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    isDraggingRef.current = false;
    setIsDraggingState(false);
  };

  // Manejo de Gestos Táctiles Móviles (Pan 1 dedo, Pinch 2 dedos)
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsDraggingState(true);
      touchState.current = {
        mode: "pan",
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        initialX: viewTransform.x,
        initialY: viewTransform.y,
        initialDistance: 0,
        initialZoom: viewTransform.zoom,
      };
    } else if (e.touches.length === 2) {
      setIsDraggingState(true);
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      touchState.current = {
        mode: "pinch",
        startX: 0,
        startY: 0,
        initialX: viewTransform.x,
        initialY: viewTransform.y,
        initialDistance: Math.max(10, dist),
        initialZoom: viewTransform.zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchState.current.mode === "pan" && e.touches.length === 1) {
      const dx = e.touches[0].clientX - touchState.current.startX;
      const dy = e.touches[0].clientY - touchState.current.startY;
      setViewTransform((prev) => ({
        ...prev,
        x: touchState.current.initialX + dx,
        y: touchState.current.initialY + dy,
      }));
    } else if (touchState.current.mode === "pinch" && e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const ratio = dist / touchState.current.initialDistance;
      const newZoom = Math.max(0.6, Math.min(2.5, touchState.current.initialZoom * ratio));
      setViewTransform((prev) => ({
        ...prev,
        zoom: Number(newZoom.toFixed(2)),
      }));
    }
  };

  const handleTouchEnd = () => {
    touchState.current.mode = "none";
    setIsDraggingState(false);
  };

  // Porcentajes de las bolsas con simulación incluida
  const effTacticaTotal = tacticaTotal;
  const lpPct = totalCapital > 0 ? ((largoPlazoTotal / totalCapital) * 100).toFixed(1) : "—";
  const tacPct = totalCapital > 0 ? ((effTacticaTotal / totalCapital) * 100).toFixed(1) : "—";
  const sueloPct =
    largoPlazoTotal > 0
      ? ((sueloTotal / largoPlazoTotal) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })
      : "—";
  const conviccionPct =
    largoPlazoTotal > 0
      ? ((conviccionTotal / largoPlazoTotal) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })
      : "—";

  const selectedEffectiveVal = selectedNode
    ? selectedNode.isTacticalReserve
      ? selectedNode.val
      : selectedNode.val + (selectedNode.simulatedDelta || 0)
    : 0;

  return (
    <>
      <div
        ref={containerRef}
        style={{ touchAction: "none" }}
        className="w-full h-[380px] sm:h-[550px] relative select-none rounded-2xl overflow-hidden bg-[#070a10] border border-white/[0.08] font-mono"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {/* 1. LEYENDA DISCRETA SUPERIOR IZQUIERDA */}
        <div className="absolute top-3 left-3 z-20 pointer-events-none flex items-center gap-2 flex-wrap">
          <div className="px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md border border-white/[0.08] text-[10px] text-zinc-400 flex items-center gap-2.5">
            <span className="flex items-center gap-1.5 text-sky-400">
              <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.6)]" />
              <span>Suelo ({nodes.filter((node) => node.bag === "suelo").length})</span>
            </span>
            <span className="flex items-center gap-1.5 text-indigo-400">
              <span className="w-2 h-2 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.6)]" />
              <span>Convicciones ({nodes.filter((node) => node.bag === "conviccion").length})</span>
            </span>
            <span className="flex items-center gap-1.5 text-amber-400">
              <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
              <span>Táctica ({nodes.filter((node) => node.bag === "tactica" && !node.isTacticalReserve).length})</span>
            </span>
          </div>
        </div>

        {/* 2. CONTROLES 2D EN LA ESQUINA INFERIOR DERECHA (TÁCTILES 32x32) */}
        <div
          className="absolute bottom-3 right-3 z-30 flex items-center gap-1 p-1 rounded-lg bg-black/65 backdrop-blur-md border border-white/[0.1] opacity-80 hover:opacity-100 transition-opacity shadow-lg"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Acercar zoom"
            onClick={() => handleZoom(0.15)}
            className="w-8 h-8 rounded bg-white/[0.06] hover:bg-white/[0.15] text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
            title="Zoom +"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Alejar zoom"
            onClick={() => handleZoom(-0.15)}
            className="w-8 h-8 rounded bg-white/[0.06] hover:bg-white/[0.15] text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
            title="Zoom -"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Centrar vista"
            onClick={handleResetView}
            className="w-8 h-8 rounded bg-white/[0.06] hover:bg-white/[0.15] text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
            title="Centrar"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] text-zinc-300 px-1.5 font-bold tabular-nums">
            {Math.round(viewTransform.zoom * 100)}%
          </span>
        </div>

        {/* 3. LIENZO SVG 2D CON MALLA DE PUNTITOS VISIBLES CON PROFUNDIDAD */}
        <svg
          className="w-full h-full cursor-grab active:cursor-grabbing"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <pattern id="grid-dots-visible" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.2" fill="#ffffff" fillOpacity="0.11" />
            </pattern>

            <radialGradient id="glow-largo-plazo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.08" />
              <stop offset="70%" stopColor="#38bdf8" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
            </radialGradient>

            <radialGradient id="glow-tactica" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.10" />
              <stop offset="70%" stopColor="#fbbf24" stopOpacity="0.02" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.0" />
            </radialGradient>

            <radialGradient id="glow-unclassified" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#a855f7" stopOpacity="0.15" />
              <stop offset="80%" stopColor="#a855f7" stopOpacity="0.0" />
            </radialGradient>
          </defs>

          {/* Fondo oscuro base */}
          <rect width="100%" height="100%" fill="#070a10" />

          {/* GRUPO CON TRANSFORMACIÓN PAN & ZOOM */}
          <g
            transform={`translate(${viewTransform.x}, ${viewTransform.y}) scale(${viewTransform.zoom})`}
            style={{
              transformOrigin: `${layout.width / 2}px ${layout.height / 2}px`,
              transition: isDraggingState ? "none" : "transform 0.05s ease-out",
            }}
          >
            <rect x="-400" y="-300" width="1650" height="1120" fill="url(#grid-dots-visible)" />

            {/* TERRITORIO 1: BOLSA DE LARGO PLAZO */}
            <g>
              <ellipse cx={layout.lpX} cy={layout.centerY} rx={layout.lpR} ry={layout.lpRy} fill="url(#glow-largo-plazo)" />
              <ellipse
                cx={layout.lpX}
                cy={layout.centerY}
                rx={layout.lpR}
                ry={layout.lpRy}
                fill="none"
                stroke="#38bdf8"
                strokeOpacity="0.25"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />

              <g transform={`translate(${layout.lpX - 205}, ${layout.centerY - layout.lpRy - 44})`}>
                <rect x="0" y="0" width="410" height="34" rx="8" fill="#0c1322" stroke="rgba(56,189,248,0.3)" strokeWidth="1" />
                <text x="205" y="17" textAnchor="middle" dominantBaseline="middle" fill="#38bdf8" fontSize="14" fontWeight="bold" fontFamily="monospace">
                  BOLSA 1: LARGO PLAZO ({lpPct}%) · {formatEur(largoPlazoTotal)}
                </text>
              </g>
              <text x={layout.lpX} y={layout.centerY - layout.lpRy + 6} textAnchor="middle" fill="#71717a" fontSize="10">
                Suelo y Convicción: % del largo plazo
              </text>

              <circle cx={layout.centers.suelo.x} cy={layout.centers.suelo.y} r={layout.packed.suelo.radius} fill="none" stroke="#34d399" strokeOpacity="0.2" strokeWidth="1" />
              <g transform={`translate(${layout.centers.suelo.x - 125}, ${layout.centers.suelo.y - layout.packed.suelo.radius - 36})`}>
                <rect x="0" y="0" width="250" height="28" rx="6" fill="#09181a" stroke="rgba(52,211,153,0.3)" strokeWidth="0.8" />
                <text x="125" y="14" textAnchor="middle" dominantBaseline="middle" fill="#34d399" fontSize="12" fontWeight="bold">
                  EL SUELO · {formatEur(sueloTotal)} · {sueloPct}%
                </text>
              </g>

              <circle cx={layout.centers.conviccion.x} cy={layout.centers.conviccion.y} r={layout.packed.conviccion.radius} fill="none" stroke="#818cf8" strokeOpacity="0.2" strokeWidth="1" />
              <g transform={`translate(${layout.centers.conviccion.x - 125}, ${layout.centers.conviccion.y - layout.packed.conviccion.radius - 36})`}>
                <rect x="0" y="0" width="250" height="28" rx="6" fill="#111224" stroke="rgba(129,140,248,0.3)" strokeWidth="0.8" />
                <text x="125" y="14" textAnchor="middle" dominantBaseline="middle" fill="#818cf8" fontSize="12" fontWeight="bold">
                  CONVICCIÓN · {formatEur(conviccionTotal)} · {conviccionPct}%
                </text>
              </g>
            </g>

            {/* TERRITORIO 2: BOLSA TÁCTICA / SWING */}
            <g>
              <circle cx={layout.centers.tactica.x} cy={layout.centers.tactica.y} r={layout.tacR} fill="url(#glow-tactica)" />
              <circle
                cx={layout.centers.tactica.x}
                cy={layout.centers.tactica.y}
                r={layout.tacR}
                fill="none"
                stroke="#fbbf24"
                strokeOpacity="0.3"
                strokeWidth="1.2"
                strokeDasharray="5 5"
              />

              <g transform={`translate(${layout.centers.tactica.x - 180}, ${layout.centers.tactica.y - layout.tacR - 44})`}>
                <rect x="0" y="0" width="360" height="34" rx="8" fill="#181308" stroke="rgba(251,191,36,0.35)" strokeWidth="1" />
                <text x="180" y="17" textAnchor="middle" dominantBaseline="middle" fill="#fbbf24" fontSize="14" fontWeight="bold" fontFamily="monospace">
                  BOLSA 2: TÁCTICA ({tacPct}%) · {formatEur(effTacticaTotal)}
                </text>
              </g>
            </g>

            {/* TERRITORIO 3: ÓRBITA DE ENTRADA (PENDIENTES DE ASIGNAR) */}
            {unclassifiedPositions.length > 0 && (
              <g>
                <circle cx={layout.centers.unclassified.x} cy={layout.centers.unclassified.y} r={layout.packed.unclassified.radius} fill="url(#glow-unclassified)" />
                <circle
                  cx={layout.centers.unclassified.x}
                  cy={layout.centers.unclassified.y}
                  r={layout.packed.unclassified.radius}
                  fill="none"
                  stroke="#c084fc"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <text x={layout.centers.unclassified.x} y={layout.centers.unclassified.y - layout.packed.unclassified.radius - 15} textAnchor="middle" fill="#c084fc" fontSize="9" fontWeight="bold">
                  NUEVAS PENDIENTES DE ASIGNAR
                </text>
              </g>
            )}

            {/* RENDERIZADO DE BURBUJAS */}
            {nodes.map((node) => {
              const hasSim = simulationAmount > 0;
              const isDimmed = hasSim && !node.isSimulatedReceiver;
              const displayAmount = node.isTacticalReserve
                ? node.val
                : node.val + (node.simulatedDelta || 0);

              let fillColor = "#0e1a2d";
              let strokeColor = "#38bdf8";
              let glowFilter = "drop-shadow(0 0 6px rgba(56, 189, 248, 0.4))";

              if (node.isTacticalReserve) {
                fillColor = "#18181b";
                strokeColor = "#f4f4f5";
                glowFilter = "drop-shadow(0 0 10px rgba(244, 244, 245, 0.75))";
              } else if (node.bag === "suelo") {
                fillColor = "#081b1d";
                strokeColor = "#34d399";
                glowFilter = "drop-shadow(0 0 7px rgba(52, 211, 153, 0.45))";
              } else if (node.bag === "conviccion") {
                fillColor = "#14142d";
                strokeColor = node.isOverLimit
                  ? "#f43f5e"
                  : node.isNearLimit
                  ? "#f59e0b"
                  : "#818cf8";
                glowFilter = node.isOverLimit
                  ? "drop-shadow(0 0 8px rgba(244, 63, 94, 0.6))"
                  : node.isNearLimit
                  ? "drop-shadow(0 0 8px rgba(245, 158, 11, 0.6))"
                  : "drop-shadow(0 0 6px rgba(129, 140, 248, 0.4))";
              } else if (node.bag === "tactica") {
                fillColor = "#1f180a";
                strokeColor = "#fbbf24";
                glowFilter = "drop-shadow(0 0 7px rgba(251, 191, 36, 0.45))";
              } else if (node.bag === "unclassified") {
                fillColor = "#1c0d2b";
                strokeColor = "#c084fc";
                glowFilter = "drop-shadow(0 0 8px rgba(192, 132, 252, 0.6))";
              }

              return (
                <g
                  key={`node-${node.bag}-${node.ticker}`}
                  data-testid={`node-${node.ticker}`}
                  transform={`translate(${node.x}, ${node.y})`}
                  className={`cursor-pointer transition-opacity duration-200 hover:brightness-125 asset-orbit-bubble ${
                    isDimmed ? "opacity-55" : "opacity-100"
                  }`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedNode(node);
                  }}
                >
                  {/* Insignia flotante con la inyección simulada (+XX €) */}
                  {node.isSimulatedReceiver && node.simulatedDelta && (
                    <g transform={`translate(0, -${node.r + 14})`}>
                      <rect
                        x="-22"
                        y="-8"
                        width="44"
                        height="16"
                        rx="4"
                        fill="#062e24"
                        stroke="#34d399"
                        strokeWidth="1"
                      />
                      <text
                        textAnchor="middle"
                        dy="3.5"
                        fill="#34d399"
                        fontSize="8"
                        fontWeight="bold"
                        fontFamily="monospace"
                      >
                        +{Math.round(node.simulatedDelta)} €
                      </text>
                    </g>
                  )}

                  {/* Halo de aviso si supera 8% / 10% */}
                  {(node.isNearLimit || node.isOverLimit) && !node.isTacticalReserve && (
                    <circle
                      r={node.r + 5}
                      fill="none"
                      stroke={node.isOverLimit ? "#f43f5e" : "#f59e0b"}
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                      className="animate-spin"
                      style={{ transformOrigin: "0 0", animationDuration: "10s" }}
                    />
                  )}

                  {/* Esfera del activo */}
                  <circle
                    r={node.r}
                    fill={fillColor}
                    stroke={strokeColor}
                    strokeWidth={node.isSimulatedReceiver ? 2.5 : 1.8}
                    strokeDasharray={node.isTacticalReserve ? "4 3" : undefined}
                    style={{ filter: glowFilter }}
                  />

                  {/* Línea 1: Ticker */}
                  <text
                    textAnchor="middle"
                    dy="-13"
                    fill="#ffffff"
                    fontSize={Math.min(14, (node.r * 1.55) / (node.ticker.length * 0.62))}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {node.isTacticalReserve ? "CASH" : node.ticker}
                  </text>

                  {/* Línea 2: Porcentaje de peso o subtítulo */}
                  <text
                    textAnchor="middle"
                    dy="1"
                    fill={strokeColor}
                    fontSize="11"
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {node.isTacticalReserve ? "Pólvora" : `${node.weight}%`}
                  </text>

                  {/* Línea 3: Importe en euros */}
                  <text
                    textAnchor="middle"
                    dy="18"
                    fill={node.isSimulatedReceiver ? "#34d399" : "#f4f4f5"}
                    fontSize={Math.min(13, (node.r * 1.55) / (`${Math.round(displayAmount)} €`.length * 0.62))}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {node.isTacticalReserve ? `+${Math.round(displayAmount)} €` : `${Math.round(displayAmount)} €`}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* 4. MODAL DE ENFOQUE FIXED (NUNCA RECORTADO EN MÓVIL 390px) */}
      {selectedNode && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedNode.isTacticalReserve ? "Reserva Táctica (CASH)" : `Detalle de ${selectedNode.ticker}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto"
          onClick={handleCloseSelected}
        >
          <MotionPanel
            variant="modal"
            className="relative z-10 flex flex-col items-center max-w-sm w-full my-auto"
          >
            {/* A. La burbuja destacada centrada ARRIBA de la carta */}
            <div
              className="mb-3 flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  width: `${Math.min(112, Math.max(80, selectedNode.r * 2.2))}px`,
                  height: `${Math.min(112, Math.max(80, selectedNode.r * 2.2))}px`,
                }}
                className={`rounded-full flex flex-col items-center justify-center font-mono text-center p-1 border-2 ${
                  selectedNode.isTacticalReserve
                    ? "bg-[#18181b] border-zinc-100 shadow-[0_0_28px_rgba(244,244,245,0.6)]"
                    : selectedNode.bag === "suelo"
                    ? "bg-[#081b1d] border-emerald-400 shadow-[0_0_24px_rgba(52,211,153,0.5)]"
                    : selectedNode.bag === "tactica"
                    ? "bg-[#1f180a] border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.5)]"
                    : "bg-[#14142d] border-indigo-400 shadow-[0_0_24px_rgba(129,140,248,0.5)]"
                }`}
              >
                <span className="text-sm font-bold text-white">
                  {selectedNode.isTacticalReserve ? "CASH" : selectedNode.ticker}
                </span>
                <span
                  className="text-[10px] font-bold"
                  style={{ color: selectedNode.isTacticalReserve ? "#f4f4f5" : "#38bdf8" }}
                >
                  {selectedNode.isTacticalReserve ? "Pólvora Seca" : `${selectedNode.weight}%`}
                </span>
                <span className={`text-[9px] ${selectedNode.isSimulatedReceiver ? "text-emerald-300 font-bold" : "text-zinc-300"}`}>
                  {selectedNode.isTacticalReserve
                    ? `+${Math.round(selectedEffectiveVal)} €`
                    : `${Math.round(selectedEffectiveVal)} €`}
                </span>
              </div>
            </div>

            {/* B. La tarjeta de especificaciones centrada DEBAJO de la burbuja */}
            <div
              className="w-full bg-[#0e1320]/95 border border-white/[0.15] rounded-2xl p-4 sm:p-5 shadow-2xl font-mono text-xs text-zinc-100 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.06]">
                <div className="min-w-0 pr-2">
                  <span className="text-base font-bold text-white">
                    {selectedNode.isTacticalReserve ? "Reserva Táctica (CASH)" : selectedNode.ticker}
                  </span>
                  <span className="text-zinc-400 text-xs ml-1.5 font-sans">
                    ({selectedNode.name})
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={handleCloseSelected}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {selectedNode.isTacticalReserve ? (
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.08] text-[11px] text-zinc-300 font-sans leading-relaxed">
                    <span className="font-bold text-white font-mono block mb-1">Pólvora Seca Acumulada</span>
                    Liquidez simulada de la bolsa táctica, reservada para posibles operaciones a corto plazo. No representa una compra ejecutada ni obliga a invertir antes de encontrar una oportunidad.
                  </div>
                  <div className="p-2 rounded bg-zinc-800/40 border border-zinc-700/50 flex items-center justify-between text-xs font-bold text-zinc-200">
                    <span>Liquidez Disponible:</span>
                    <span className="text-emerald-400 font-mono">+{formatEur(selectedNode.val)}</span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div className="p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                      <span className="text-zinc-500 block">Capital Invertido</span>
                      <span className="font-bold text-zinc-100 text-xs mt-0.5 block tabular-nums">
                        {formatEur(selectedEffectiveVal)}
                      </span>
                      {selectedNode.simulatedDelta && selectedNode.simulatedDelta > 0 ? (
                        <span className="text-[9px] text-emerald-400 font-semibold block mt-0.5 tabular-nums">
                          +{Math.round(selectedNode.simulatedDelta)} € simulados
                        </span>
                      ) : null}
                    </div>

                    <div className="p-2 rounded bg-white/[0.02] border border-white/[0.05]">
                      <span className="text-zinc-500 block">Peso en Cartera</span>
                      <span
                        className={`font-bold text-xs mt-0.5 inline-flex items-center gap-1 flex-wrap ${
                          selectedNode.isOverLimit
                            ? "text-rose-400"
                            : selectedNode.isNearLimit
                            ? "text-amber-400"
                            : "text-sky-300"
                        }`}
                      >
                        <span className="tabular-nums">{selectedNode.weight}%</span>
                        {selectedNode.isOverLimit ? (
                          <span className="inline-flex items-center gap-0.5 text-rose-300 bg-rose-500/20 px-1 py-0.5 rounded text-[9px] font-bold">
                            &gt; 10%
                          </span>
                        ) : selectedNode.isNearLimit ? (
                          <span className="inline-flex items-center gap-0.5 text-amber-400 text-[10px] font-normal">
                            <AlertCircle className="w-3 h-3" /> Tope 10%
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </div>

                  {/* Selector de Reasignación Rápida (3 bolsas sin pérdida destructiva) */}
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[9px] uppercase tracking-wider text-zinc-400 font-bold block">
                      Reasignar Bolsa (Abel Castro):
                    </span>

                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onReassignAsset(selectedNode.ticker, "suelo");
                          setSelectedNode((prev) => (prev ? { ...prev, bag: "suelo" } : null));
                        }}
                        className={`p-2 rounded-lg border text-[10px] font-bold text-left transition-colors flex items-center gap-1 ${
                          selectedNode.bag === "suelo"
                            ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                            : "bg-white/[0.03] text-zinc-400 border-white/[0.06] hover:text-white"
                        }`}
                      >
                        <ShieldCheck className="w-3 h-3 text-sky-400 shrink-0" />
                        <span className="truncate">El Suelo</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onReassignAsset(selectedNode.ticker, "largo_plazo");
                          setSelectedNode((prev) => (prev ? { ...prev, bag: "conviccion" } : null));
                        }}
                        className={`p-2 rounded-lg border text-[10px] font-bold text-left transition-colors flex items-center gap-1 ${
                          selectedNode.bag === "conviccion"
                            ? "bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
                            : "bg-white/[0.03] text-zinc-400 border-white/[0.06] hover:text-white"
                        }`}
                      >
                        <Target className="w-3 h-3 text-indigo-400 shrink-0" />
                        <span className="truncate">Convicc.</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onReassignAsset(selectedNode.ticker, "tactica");
                          setSelectedNode((prev) => (prev ? { ...prev, bag: "tactica" } : null));
                        }}
                        className={`p-2 rounded-lg border text-[10px] font-bold text-left transition-colors flex items-center gap-1 ${
                          selectedNode.bag === "tactica"
                            ? "bg-amber-400/20 text-amber-300 border-amber-400/40"
                            : "bg-white/[0.03] text-zinc-400 border-white/[0.06] hover:text-white"
                        }`}
                      >
                        <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                        <span className="truncate">Táctica</span>
                      </button>
                    </div>
                  </div>

                  {/* Botón de ver ficha técnica completa */}
                  {selectedNode.pos && onSelectAsset && (
                    <div className="pt-2 border-t border-white/[0.06] flex justify-between items-center text-[11px]">
                      <span className="text-zinc-500 font-sans">¿Ver gráfico y velas?</span>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAsset(selectedNode.pos!);
                          setSelectedNode(null);
                        }}
                        className="text-sky-400 hover:text-sky-300 font-bold flex items-center gap-1 transition-colors"
                      >
                        <span>Abrir Ficha Técnica</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </MotionPanel>
        </div>
      )}
    </>
  );
}
