"use client";

import { useEffect } from "react";

/**
 * En Recharts v2, tocar/deslizar un gráfico en móvil activa el tooltip interno
 * pero nunca lo cierra en `touchend`/`touchcancel` (y los navegadores móviles
 * suelen disparar un `mousemove` sintético justo después de levantar el dedo).
 *
 * Este componente global escucha el fin del toque sobre cualquier `.recharts-wrapper`
 * y dispara `mouseout` (que React delega como `onMouseLeave` de Recharts) para
 * ocultar el tooltip, el cursor vertical y el `activeDot` de inmediato, sin afectar
 * al hover con ratón en escritorio ni a los clics/taps interactivos.
 */
function dismissRechartsWrapper(wrapper: Element | null) {
  if (!wrapper || !wrapper.isConnected) return;

  const surface = wrapper.querySelector(".recharts-surface");
  const targets: Element[] = surface ? [surface, wrapper] : [wrapper];

  for (const target of targets) {
    target.dispatchEvent(
      new MouseEvent("mouseout", {
        bubbles: true,
        cancelable: true,
        relatedTarget: document.body,
      })
    );

    if (typeof PointerEvent !== "undefined") {
      target.dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          cancelable: true,
          pointerType: "touch",
          relatedTarget: document.body,
        })
      );
    }

    target.dispatchEvent(
      new MouseEvent("mouseleave", {
        bubbles: false,
        cancelable: false,
        relatedTarget: document.body,
      })
    );
  }
}

export default function ChartTouchDismiss() {
  useEffect(() => {
    let activeWrapper: Element | null = null;
    let isTouchingChart = false;
    let rafId: number | null = null;
    let timerIds: number[] = [];

    const clearPending = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      for (const id of timerIds) {
        window.clearTimeout(id);
      }
      timerIds = [];
    };

    const scheduleDismiss = (wrapper: Element) => {
      dismissRechartsWrapper(wrapper);

      // Barridos cortos para neutralizar el `mousemove` sintético post-touchend en iOS/Android
      rafId = requestAnimationFrame(() => {
        if (!isTouchingChart) dismissRechartsWrapper(wrapper);
      });
      timerIds.push(
        window.setTimeout(() => {
          if (!isTouchingChart) dismissRechartsWrapper(wrapper);
        }, 80),
        window.setTimeout(() => {
          if (!isTouchingChart) dismissRechartsWrapper(wrapper);
        }, 220)
      );
    };

    const handleTouchStart = (e: TouchEvent) => {
      const target = e.target as Element | null;
      const wrapper = target?.closest(".recharts-wrapper") ?? null;

      if (wrapper) {
        clearPending();
        if (activeWrapper && activeWrapper !== wrapper) {
          dismissRechartsWrapper(activeWrapper);
        }
        activeWrapper = wrapper;
        isTouchingChart = true;
      } else {
        isTouchingChart = false;
        if (activeWrapper) {
          clearPending();
          dismissRechartsWrapper(activeWrapper);
          activeWrapper = null;
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length > 0) return;
      if (!activeWrapper) {
        isTouchingChart = false;
        return;
      }

      isTouchingChart = false;
      const wrapperToClose = activeWrapper;
      activeWrapper = null;
      clearPending();
      scheduleDismiss(wrapperToClose);
    };

    const handleTouchCancel = () => {
      isTouchingChart = false;
      if (!activeWrapper) return;
      const wrapperToClose = activeWrapper;
      activeWrapper = null;
      clearPending();
      scheduleDismiss(wrapperToClose);
    };

    document.addEventListener("touchstart", handleTouchStart, { capture: true, passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleTouchCancel, { passive: true });

    return () => {
      clearPending();
      document.removeEventListener("touchstart", handleTouchStart, { capture: true });
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, []);

  return null;
}
