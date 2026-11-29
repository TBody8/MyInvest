import type { T212Position } from "@/types/trading212";
import { cleanTicker, isETF } from "@/lib/utils";
import { positionCapital } from "@/lib/capitalWeight";

export type AssetBucket = "suelo" | "conviccion" | "tactica" | "unclassified";
export type CustomClassificationMap = Record<string, "suelo" | "largo_plazo" | "tactica">;

export const CUSTOM_CLASSIFICATION_STORAGE_KEY = "custom_asset_classification_v1";
export const DEFAULT_TACTICAL_TICKERS = ["CVX", "LLY", "VST"];
export const DEFAULT_LONG_TERM_STOCKS = ["NVDA", "AVGO", "NFLX", "SPCX"];

export function readCustomClassifications(): CustomClassificationMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CUSTOM_CLASSIFICATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const normalized: CustomClassificationMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === "suelo" || v === "largo_plazo" || v === "tactica") {
        normalized[cleanTicker(k).toUpperCase()] = v;
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

export function writeCustomClassifications(map: CustomClassificationMap): void {
  if (typeof window === "undefined") return;
  try {
    const normalized: CustomClassificationMap = {};
    for (const [k, v] of Object.entries(map)) {
      normalized[cleanTicker(k).toUpperCase()] = v;
    }
    localStorage.setItem(CUSTOM_CLASSIFICATION_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage errors
  }
}

export function classifyPositionBucket(
  pos: T212Position,
  customMap: CustomClassificationMap,
): AssetBucket {
  const key = cleanTicker(pos.ticker).toUpperCase();
  const custom = customMap[key] ?? customMap[pos.ticker.toUpperCase()];
  if (custom === "suelo") return "suelo";
  if (custom === "tactica") return "tactica";
  if (custom === "largo_plazo") return "conviccion";
  if (isETF(pos)) return "suelo";
  if (DEFAULT_TACTICAL_TICKERS.includes(key)) return "tactica";
  if (DEFAULT_LONG_TERM_STOCKS.includes(key)) return "conviccion";
  return "unclassified";
}

export interface PortfolioBucketSummary {
  sueloCapital: number;
  conviccionCapital: number;
  tacticaCapital: number;
  largoPlazoCapital: number;
  totalCapital: number;
  sueloPctOfLongTerm: number;
  conviccionPctOfLongTerm: number;
  sueloPctOfTotal: number;
  conviccionPctOfTotal: number;
  tacticaPctOfTotal: number;
}

/**
 * Fuente única de verdad para Suelo / Convicción / Táctica usada tanto en
 * SueloIndicatorBar (Mi Cartera) como en PortfolioMapTab (Mapa Cartera).
 */
export function summarizePortfolioBuckets(
  positions: T212Position[],
  customMap: CustomClassificationMap,
): PortfolioBucketSummary {
  let sueloCapital = 0;
  let conviccionCapital = 0;
  let tacticaCapital = 0;

  for (const pos of positions) {
    const cap = positionCapital(pos);
    const bucket = classifyPositionBucket(pos, customMap);
    if (bucket === "suelo") sueloCapital += cap;
    else if (bucket === "tactica") tacticaCapital += cap;
    else if (bucket === "conviccion") conviccionCapital += cap;
  }

  const largoPlazoCapital = sueloCapital + conviccionCapital;
  const totalCapital = largoPlazoCapital + tacticaCapital;

  return {
    sueloCapital,
    conviccionCapital,
    tacticaCapital,
    largoPlazoCapital,
    totalCapital,
    sueloPctOfLongTerm:
      largoPlazoCapital > 0 ? Number(((sueloCapital / largoPlazoCapital) * 100).toFixed(1)) : 0,
    conviccionPctOfLongTerm:
      largoPlazoCapital > 0
        ? Number(((conviccionCapital / largoPlazoCapital) * 100).toFixed(1))
        : 0,
    sueloPctOfTotal:
      totalCapital > 0 ? Number(((sueloCapital / totalCapital) * 100).toFixed(1)) : 0,
    conviccionPctOfTotal:
      totalCapital > 0 ? Number(((conviccionCapital / totalCapital) * 100).toFixed(1)) : 0,
    tacticaPctOfTotal:
      totalCapital > 0 ? Number(((tacticaCapital / totalCapital) * 100).toFixed(1)) : 0,
  };
}
