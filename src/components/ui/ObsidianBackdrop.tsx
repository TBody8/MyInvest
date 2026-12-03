"use client";

export type ObsidianBackdropVariant =
  | "portfolio"
  | "map"
  | "macro"
  | "fundamentals"
  | "plan";

interface ObsidianBackdropProps {
  variant: ObsidianBackdropVariant;
}

/**
 * Fondo arquitectónico estilo Obsidian (inspirado en Fey / Linear),
 * adaptado dinámicamente a cada vista para mantener máxima legibilidad
 * financiera y cero ruido geométrico sobre el visor orbital 2D.
 */
export default function ObsidianBackdrop({ variant }: ObsidianBackdropProps) {
  const showGrid = variant !== "map";
  const showBeams = variant === "portfolio" || variant === "plan";
  const showTopo = variant === "portfolio" || variant === "plan";

  const auraTopClass =
    variant === "macro"
      ? "obsidian-aura-amber"
      : variant === "fundamentals"
        ? "obsidian-aura-purple"
        : "obsidian-aura-emerald";

  const gridOpacityClass =
    variant === "macro"
      ? "opacity-65"
      : variant === "fundamentals"
        ? "opacity-55"
        : "opacity-100";

  return (
    <div
      className="obsidian-backdrop"
      data-variant={variant}
      aria-hidden="true"
    >
      {/* Grano editorial fino (fijo, pointer-events: none) */}
      <svg className="obsidian-grain" focusable="false">
        <filter id="obsidian-app-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.78"
            numOctaves="2"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#obsidian-app-grain)" />
      </svg>

      {/* Velos atmosféricos radiales con respiración lenta a 60fps */}
      <div
        className={`obsidian-aura obsidian-aura-1 transition-all duration-700 ${auraTopClass}`}
      />
      <div className="obsidian-aura obsidian-aura-2 obsidian-aura-sky transition-opacity duration-700" />
      <div
        className={`obsidian-aura obsidian-aura-3 transition-opacity duration-700 ${
          variant === "map" ? "opacity-35" : "opacity-65"
        } ${auraTopClass}`}
      />

      {/* Cuadrícula arquitectónica de coordenadas enmascarada */}
      <div
        className={`obsidian-grid transition-opacity duration-500 ${
          showGrid ? gridOpacityClass : "opacity-0"
        }`}
      />

      {/* Pulsos de señal 1px (solo Desktop y vistas limpias) */}
      <div
        className={`obsidian-beams hidden md:block transition-opacity duration-500 ${
          showBeams ? "opacity-100" : "opacity-0"
        }`}
      >
        <span className="obsidian-beam-h obsidian-beam-h-1" />
        <span className="obsidian-beam-h obsidian-beam-h-2" />
        <span className="obsidian-beam-v obsidian-beam-v-1" />
      </div>

      {/* Arcos topográficos sutiles (ocultos en Mapa Cartera, Macro y Fundamentales) */}
      <div
        className={`obsidian-topo hidden md:block transition-opacity duration-500 ${
          showTopo ? "opacity-100" : "opacity-0"
        }`}
      >
        <svg className="obsidian-topo-svg" viewBox="0 0 1440 760" fill="none">
          <path
            d="M -80 540 C 260 360, 560 660, 960 410 C 1180 272, 1340 310, 1520 220"
            stroke="var(--obsidian-topo-stroke)"
            strokeWidth="1"
          />
          <path
            d="M -80 610 C 290 420, 590 710, 990 465 C 1200 336, 1350 370, 1520 290"
            stroke="var(--obsidian-topo-accent)"
            strokeWidth="1"
            strokeDasharray="5 9"
          />
          <circle
            cx="1160"
            cy="320"
            r="320"
            stroke="var(--obsidian-topo-stroke)"
            strokeWidth="1"
          />
          <circle
            cx="1160"
            cy="320"
            r="440"
            stroke="var(--obsidian-topo-stroke)"
            strokeWidth="1"
            strokeDasharray="3 10"
          />
        </svg>
      </div>
    </div>
  );
}
