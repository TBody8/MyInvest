"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Monta modales, cajones y gráficos a pantalla completa directamente en `document.body`
 * de forma síncrona en cliente (para que los refs y `useEffect` de gráficos como
 * Lightweight Charts tengan el contenedor montado en el primer render).
 */
export default function ModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}
