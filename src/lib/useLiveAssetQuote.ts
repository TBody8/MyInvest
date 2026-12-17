"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";

export interface LiveQuoteResponse {
  ticker: string;
  symbol: string;
  price: number;
  changePct: number | null;
  currency: string;
  marketState: string;
  timestamp: number;
}

/**
 * Polling ligero cada 5 segundos para cotización en vivo:
 * - Solo activo mientras `enabled` es true (drawer abierto)
 * - Se pausa automáticamente si la pestaña está oculta (`visibilityState !== "visible"`)
 * - Se pausa automáticamente si Yahoo reporta `marketState === "CLOSED"`
 * - Expone `flash: "up" | "down" | null` durante 350ms al cambiar el precio
 */
export function useLiveAssetQuote(ticker: string | null | undefined, enabled: boolean) {
  const [isVisible, setIsVisible] = useState<boolean>(
    typeof document === "undefined" ? true : document.visibilityState === "visible"
  );
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  const prevPriceRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => setIsVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    prevPriceRef.current = null;
    setFlash(null);
  }, [ticker]);

  const query = useQuery<LiveQuoteResponse>({
    queryKey: ["live-asset-quote", ticker],
    enabled: Boolean(enabled && ticker),
    queryFn: async () => {
      const res = await fetch(`/api/asset/quote?ticker=${encodeURIComponent(ticker!)}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Quote unavailable");
      return res.json();
    },
    refetchInterval: (q) => {
      if (!enabled || !isVisible) return false;
      const state = q.state.data?.marketState;
      if (state === "CLOSED") return false;
      return 3000;
    },
    refetchOnWindowFocus: false,
    staleTime: 0,
    retry: false,
  });

  useEffect(() => {
    const nextPrice = query.data?.price;
    if (typeof nextPrice !== "number" || !Number.isFinite(nextPrice)) return;
    const prev = prevPriceRef.current;
    prevPriceRef.current = nextPrice;
    if (prev !== null && nextPrice !== prev) {
      setFlash(nextPrice > prev ? "up" : "down");
      const timer = window.setTimeout(() => setFlash(null), 380);
      return () => window.clearTimeout(timer);
    }
  }, [query.data?.price]);

  const marketState = query.data?.marketState || null;
  const isLiveMarket =
    marketState === "REGULAR" || marketState === "PRE" || marketState === "POST";

  return {
    livePrice: query.data?.price ?? null,
    liveChangePct: query.data?.changePct ?? null,
    marketState,
    isLiveMarket,
    flash,
  };
}
