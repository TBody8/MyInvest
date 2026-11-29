"use client";

import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

type MotionVariant = "tab" | "modal" | "sheet" | "dropdown";

interface MotionPanelProps {
  variant?: MotionVariant;
  className?: string;
  children: ReactNode;
}

const PRESETS: Record<MotionVariant, { from: gsap.TweenVars; duration: number; ease: string }> = {
  tab: {
    from: { opacity: 0, y: 8 },
    duration: 0.22,
    ease: "power2.out",
  },
  modal: {
    from: { opacity: 0, y: 12, scale: 0.98 },
    duration: 0.24,
    ease: "power3.out",
  },
  sheet: {
    from: { opacity: 0, y: 24 },
    duration: 0.26,
    ease: "power3.out",
  },
  dropdown: {
    from: { opacity: 0, y: -4, scale: 0.97 },
    duration: 0.16,
    ease: "power2.out",
  },
};

/**
 * Contenedor de entrada GPU (solo transform + opacity) con limpieza automática GSAP
 * y respeto estricto a prefers-reduced-motion.
 */
export default function MotionPanel({
  variant = "tab",
  className = "",
  children,
}: MotionPanelProps) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      if (
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        return;
      }
      const preset = PRESETS[variant];
      gsap.from(el, {
        ...preset.from,
        duration: preset.duration,
        ease: preset.ease,
        clearProps: "transform,opacity",
      });
    },
    { scope: ref },
  );

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
