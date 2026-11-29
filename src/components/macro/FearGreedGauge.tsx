"use client";

import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Gauge, RefreshCw, AlertCircle } from "lucide-react";
import AnimatedNumber from "@/components/ui/AnimatedNumber";

gsap.registerPlugin(useGSAP);

interface SentimentPayload {
  score: number;
  rating: string;
  previousClose?: number | null;
  previous1Week?: number | null;
  previous1Month?: number | null;
  previous1Year?: number | null;
  timestamp?: string;
}

const CX = 100;
const CY = 100;
const R = 80;

function scoreToArcPath(startScore: number, endScore: number): string {
  const gapStart = startScore === 0 ? 0 : 1.2;
  const gapEnd = endScore === 100 ? 0 : 1.2;
  const startDeg = 180 - (startScore / 100) * 180 - gapStart;
  const endDeg = 180 - (endScore / 100) * 180 + gapEnd;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = CX + R * Math.cos(toRad(startDeg));
  const y1 = CY - R * Math.sin(toRad(startDeg));
  const x2 = CX + R * Math.cos(toRad(endDeg));
  const y2 = CY - R * Math.sin(toRad(endDeg));

  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

// Segmentos proporcionales a los umbrales reales de CNN Fear & Greed:
// 0-25 (45° rojo), 25-45 (36° naranja), 45-55 (18° amarillo), 55-75 (36° lima), 75-100 (45° esmeralda)
const CNN_ARCS = [
  { key: "extreme-fear", d: scoreToArcPath(0, 25), stroke: "#f43f5e", opacity: 0.88 },
  { key: "fear", d: scoreToArcPath(25, 45), stroke: "#f97316", opacity: 0.84 },
  { key: "neutral", d: scoreToArcPath(45, 55), stroke: "#eab308", opacity: 0.84 },
  { key: "greed", d: scoreToArcPath(55, 75), stroke: "#84cc16", opacity: 0.84 },
  { key: "extreme-greed", d: scoreToArcPath(75, 100), stroke: "#10b981", opacity: 0.88 },
];

function getZoneColor(s: number): string {
  if (s <= 25) return "#f43f5e"; // Carmesí / Extreme Fear
  if (s <= 45) return "#f97316"; // Naranja / Fear
  if (s <= 55) return "#eab308"; // Amarillo / Neutral
  if (s <= 75) return "#84cc16"; // Verde lima / Greed
  return "#10b981"; // Esmeralda / Extreme Greed
}

function formatHistoryValue(val?: number | null): string {
  return typeof val === "number" && Number.isFinite(val) ? String(Math.round(val)) : "—";
}

export default function FearGreedGauge() {
  const containerRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<SVGGElement>(null);

  const { data, isLoading, isError, refetch } = useQuery<SentimentPayload>({
    queryKey: ["market-sentiment-fear-greed"],
    queryFn: async () => {
      const res = await fetch("/api/macro/sentiment");
      if (!res.ok) throw new Error("Error cargando índice de sentimiento");
      return res.json();
    },
    staleTime: 5 * 60 * 1000,
  });

  const score = typeof data?.score === "number" && Number.isFinite(data.score) ? data.score : null;

  useGSAP(
    () => {
      if (score === null || !needleRef.current) return;
      const clamped = Math.max(0, Math.min(100, score));
      const targetAngle = -90 + (clamped / 100) * 180;
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (reduced) {
        gsap.set(needleRef.current, { rotation: targetAngle, svgOrigin: "100 100" });
      } else {
        gsap.fromTo(
          needleRef.current,
          { rotation: -90, svgOrigin: "100 100" },
          {
            rotation: targetAngle,
            duration: 0.9,
            ease: "back.out(1.25)",
            overwrite: true,
          }
        );
      }
    },
    { dependencies: [score], scope: containerRef }
  );

  if (isLoading) {
    return (
      <div className="h-full border border-white/[0.06] rounded-xl bg-[#080b11]/80 p-3.5 sm:p-4 font-mono text-zinc-100 flex flex-col justify-between select-none">
        <div className="flex items-center justify-between pb-2 border-b border-white/[0.04]">
          <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] uppercase tracking-wider font-bold">
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            <span>Sentimiento de Mercado</span>
          </div>
          <span className="text-[10px] text-zinc-500 font-sans">CNN Fear &amp; Greed</span>
        </div>

        <div className="flex flex-col items-center justify-center my-3 gap-2">
          <div className="w-40 h-20 rounded-t-full border-8 border-white/[0.06] border-b-0 animate-pulse" />
          <div className="w-12 h-6 rounded bg-white/[0.06] animate-pulse" />
          <div className="w-24 h-4 rounded-full bg-white/[0.05] animate-pulse" />
        </div>

        <div className="pt-2 border-t border-white/[0.04] grid grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => (
            <div key={i} className="p-2 rounded bg-white/[0.02] space-y-1">
              <div className="h-2 w-12 mx-auto rounded bg-white/[0.06] animate-pulse" />
              <div className="h-3 w-8 mx-auto rounded bg-white/[0.08] animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isError || score === null || !data) {
    return (
      <div className="h-full border border-white/[0.06] rounded-xl bg-[#080b11]/80 p-3.5 sm:p-4 font-mono text-zinc-100 flex flex-col justify-between select-none">
        <div className="flex items-center justify-between pb-2 border-b border-white/[0.04]">
          <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] uppercase tracking-wider font-bold">
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            <span>Sentimiento de Mercado</span>
          </div>
          <span className="text-[10px] text-zinc-500 font-sans">CNN Fear &amp; Greed</span>
        </div>

        <div className="flex flex-col items-center justify-center py-6 text-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-rose-400" />
          <p className="text-xs text-zinc-400 font-sans">
            No se pudo obtener el índice CNN Fear &amp; Greed.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-xs text-zinc-200 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reintentar</span>
          </button>
        </div>

        <div className="pt-2 border-t border-white/[0.04] grid grid-cols-3 gap-1 text-[9px] text-center">
          <div className="p-1 rounded bg-white/[0.02]">
            <span className="text-zinc-500 block">Cierre Previo</span>
            <span className="font-bold text-zinc-500 mt-0.5 block">—</span>
          </div>
          <div className="p-1 rounded bg-white/[0.02]">
            <span className="text-zinc-500 block">Hace 1 Sem.</span>
            <span className="font-bold text-zinc-500 mt-0.5 block">—</span>
          </div>
          <div className="p-1 rounded bg-white/[0.02]">
            <span className="text-zinc-500 block">Hace 1 Mes</span>
            <span className="font-bold text-zinc-500 mt-0.5 block">—</span>
          </div>
        </div>
      </div>
    );
  }

  const activeColor = getZoneColor(score);

  return (
    <div
      ref={containerRef}
      className="h-full border border-white/[0.06] rounded-xl bg-[#080b11]/80 p-3.5 sm:p-4 font-mono text-zinc-100 flex flex-col justify-between select-none"
    >
      {/* 1. Cabecera */}
      <div className="flex items-center justify-between pb-2 border-b border-white/[0.04]">
        <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] uppercase tracking-wider font-bold">
          <Gauge className="w-3.5 h-3.5 text-amber-400" />
          <span>Sentimiento de Mercado</span>
        </div>
        <span className="text-[10px] text-zinc-500 font-sans">CNN Fear &amp; Greed</span>
      </div>

      {/* 2. Tacómetro Semicircular con Aguja Analógica GSAP */}
      <div className="relative flex flex-col items-center justify-center my-1">
        <svg className="w-48 h-28" viewBox="0 0 200 115" role="img" aria-label={`Índice Fear & Greed: ${Math.round(score)}, ${data.rating}`}>
          <defs>
            <filter id="needleGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={activeColor} floodOpacity="0.8" />
            </filter>
          </defs>

          {/* 5 arcos con ángulos reales proporcionales a CNN */}
          {CNN_ARCS.map((arc) => (
            <path
              key={arc.key}
              d={arc.d}
              fill="none"
              stroke={arc.stroke}
              strokeWidth="9"
              strokeOpacity={arc.opacity}
            />
          ))}

          {/* Marcas de escala mínima, media y máxima */}
          <text x="14" y="112" fill="#71717a" fontSize="8" fontFamily="monospace">0</text>
          <text x="100" y="12" fill="#71717a" fontSize="8" fontFamily="monospace" textAnchor="middle">50</text>
          <text x="180" y="112" fill="#71717a" fontSize="8" fontFamily="monospace">100</text>

          {/* Aguja pivotada en (100, 100) animada por GSAP */}
          <g ref={needleRef}>
            <polygon points="97,100 100,24 103,100" fill="#ffffff" filter="url(#needleGlow)" />
            <circle cx="100" cy="24" r="3.2" fill={activeColor} />
            <circle cx="100" cy="100" r="7" fill="#18181b" stroke="#71717a" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="2.5" fill="#ffffff" />
          </g>
        </svg>

        {/* Lectura Digital Central */}
        <div className="text-center -mt-3">
          <div className="text-2xl font-bold tracking-tight text-white tabular-nums">
            <AnimatedNumber value={score} format={(n) => Math.round(n).toString()} duration={0.9} />
          </div>
          <div
            className="text-[10px] font-bold tracking-wider px-2 py-0.5 rounded-full inline-block mt-0.5"
            style={{
              color: activeColor,
              backgroundColor: `${activeColor}15`,
              border: `1px solid ${activeColor}30`,
            }}
          >
            {data.rating}
          </div>
        </div>
      </div>

      {/* 3. Micro-datos históricos oficiales (sin fallbacks inventados) */}
      <div className="pt-2 border-t border-white/[0.04] grid grid-cols-3 gap-1 text-[9px] text-center">
        <div className="p-1 rounded bg-white/[0.02]">
          <span className="text-zinc-500 block">Cierre Previo</span>
          <span className="font-bold text-zinc-300 mt-0.5 block tabular-nums">
            {formatHistoryValue(data.previousClose)}
          </span>
        </div>
        <div className="p-1 rounded bg-white/[0.02]">
          <span className="text-zinc-500 block">Hace 1 Sem.</span>
          <span className="font-bold text-zinc-300 mt-0.5 block tabular-nums">
            {formatHistoryValue(data.previous1Week)}
          </span>
        </div>
        <div className="p-1 rounded bg-white/[0.02]">
          <span className="text-zinc-500 block">Hace 1 Mes</span>
          <span className="font-bold text-zinc-300 mt-0.5 block tabular-nums">
            {formatHistoryValue(data.previous1Month)}
          </span>
        </div>
      </div>
    </div>
  );
}
