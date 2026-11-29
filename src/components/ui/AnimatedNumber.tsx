"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

interface AnimatedNumberProps {
  value: number;
  format: (n: number) => string;
  className?: string;
  duration?: number;
}

/**
 * Number ticker GPU-friendly (cero layout shift gracias a tabular-nums).
 * Interpola suavemente al cambiar de bróker o recibir refrescos; respeta prefers-reduced-motion.
 */
export default function AnimatedNumber({
  value,
  format,
  className = "",
  duration = 0.35,
}: AnimatedNumberProps) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const currentRef = useRef<{ val: number }>({ val: value });
  const hasMountedRef = useRef(false);
  const formatRef = useRef(format);
  formatRef.current = format;

  useGSAP(
    () => {
      const el = spanRef.current;
      if (!el) return;

      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (!hasMountedRef.current || reduced || !Number.isFinite(value)) {
        hasMountedRef.current = true;
        currentRef.current.val = value;
        el.textContent = formatRef.current(value);
        return;
      }

      if (Math.abs(currentRef.current.val - value) < 0.0001) {
        el.textContent = formatRef.current(value);
        return;
      }

      gsap.to(currentRef.current, {
        val: value,
        duration,
        ease: "power2.out",
        overwrite: true,
        onUpdate: () => {
          if (spanRef.current) {
            spanRef.current.textContent = formatRef.current(currentRef.current.val);
          }
        },
        onComplete: () => {
          currentRef.current.val = value;
          if (spanRef.current) {
            spanRef.current.textContent = formatRef.current(value);
          }
        },
      });
    },
    { dependencies: [value, duration] },
  );

  return (
    <span ref={spanRef} className={`tabular-nums ${className}`}>
      {format(value)}
    </span>
  );
}
