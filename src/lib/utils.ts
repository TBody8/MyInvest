import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// Formateador de moneda Euro (€) con convención española/europea
export function formatEur(value: number, includeSign: boolean = false): string {
  if (value === null || value === undefined || isNaN(value)) {
    return "0,00 €";
  }

  const formatted = new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (value > 0 && includeSign) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

// Formateador de porcentaje
export function formatPct(value: number, includeSign: boolean = true): string {
  if (value === null || value === undefined || isNaN(value)) {
    return "0,00 %";
  }

  const formatted = new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (value > 0 && includeSign) {
    return `+${formatted} %`;
  }
  if (value < 0) {
    return `-${formatted} %`;
  }
  return `${formatted} %`;
}

// Formatear números compactos (ej: 1,2k €)
export function formatCompactEur(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace(".", ",")}M €`;
  }
  if (Math.abs(value) >= 1_000) {
    return `${(value / 1_000).toFixed(1).replace(".", ",")}k €`;
  }
  return formatEur(value);
}

// Formateador de moneda Dólar ($) con formato estándar
export function formatUsd(value: number, includeSign: boolean = false): string {
  if (value === null || value === undefined || isNaN(value)) {
    return "$0.00";
  }

  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  if (value > 0 && includeSign) {
    return `+${formatted}`;
  }
  if (value < 0) {
    return `-${formatted}`;
  }
  return formatted;
}

// Conjunto amplio de tickers conocidos de ETFs globales y europeos
const KNOWN_ETF_TICKERS = new Set([
  // Core Global & MSCI/FTSE ETFs
  "IUSQ", "6AQQ", "IS3N", "IUSN", "IS0E", "SPCX", "VWCE", "IWDA", "EUNL", "SWDA",
  // Vanguard ETFs
  "VGWE", "VGWL", "VHYL", "VUSA", "VUAA", "VTI", "VOO", "VT", "VXUS", "VIG", "VYM", "VNQ", "BND",
  // iShares / Amundi / Invesco / Xtrackers
  "SXR8", "CSPX", "QDVE", "MEUD", "EQAC", "SPY", "QQQ", "DIA", "IWM", "SCHD", "JEPI", "JEPQ", "XLK", "XLE", "XLF"
]);

// Comprobar si un activo es un ETF (cotizado en EUR en Europa o global)
export function isETF(position: { ticker: string; name?: string }): boolean {
  if (!position) return false;
  const ticker = cleanTicker(position.ticker).toUpperCase();
  if (KNOWN_ETF_TICKERS.has(ticker)) return true;

  const name = (position.name || "").toUpperCase();
  
  // 1. Detección directa de siglas de ETF / UCITS (incluyendo variantes como U.ETFR, ETFD, etc.)
  if (/\bETF\b/i.test(name) || /ETF[RD\-\.]/i.test(name) || /\bUCITS\b/i.test(name) || /U\.ETF/i.test(name)) {
    return true;
  }

  // 2. Detección por gestoras de ETFs combinadas con términos indexados
  const hasProvider = /\b(VANGUARD|VANG\.|ISHARES|ISHS|AMUNDI|XTRACKERS|INVESCO|SPDR|LYXOR|WISDOMTREE|VANECK|DEKA)\b/i.test(name);
  const hasFundTerm = /\b(INDEX|SWAP|ALL-WORLD|FTSE|MSCI|S&P|STOXX|DIVIDEND|ACC|DIST|TREASURY|BOND)\b/i.test(name);
  if (hasProvider && hasFundTerm) {
    return true;
  }

  return false;
}

// Limpiar nombres de tickers o añadir nombre legible
export function cleanTicker(ticker: string): string {
  // Ej: "AAPL_US_EQ" -> "AAPL"
  return ticker.split("_")[0] || ticker;
}
