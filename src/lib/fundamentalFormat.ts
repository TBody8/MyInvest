/**
 * Formateador financiero unificado en español para el módulo de Fundamentales.
 * Evita mezclar decimales españoles ("65,5%") con ingleses ("+0.80%", "$215.94B").
 */

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  GBp: "£",
  GBX: "£",
  JPY: "¥",
  CHF: "CHF ",
  CAD: "CA$",
  AUD: "A$",
  HKD: "HK$",
  SEK: "SEK ",
  NOK: "NOK ",
  DKK: "DKK ",
};

export function getCurrencySymbol(currency?: string | null): string {
  if (!currency) return "$";
  return CURRENCY_SYMBOLS[currency] ?? `${currency} `;
}

export function isSameCurrency(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return true;
  const norm = (c: string) => (c === "GBp" || c === "GBX" ? "GBP" : c.toUpperCase());
  return norm(a) === norm(b);
}

export function formatDecimalEs(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("es-ES", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPriceEs(
  value: number | null | undefined,
  currency?: string | null,
  digits = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  // Yahoo Finance devuelve acciones de Londres (GBp / GBX) en peniques (100 GBp = 1 GBP)
  const normalized = currency === "GBp" || currency === "GBX" ? value / 100 : value;
  const sym = getCurrencySymbol(currency);
  const abs = Math.abs(normalized);
  const formatted = abs.toLocaleString("es-ES", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${normalized < 0 ? "-" : ""}${sym}${formatted}`;
}

export function formatCompactCurrencyEs(
  value: number | null | undefined,
  currency?: string | null,
  digits = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sym = getCurrencySymbol(currency);
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${sign}${sym}${formatDecimalEs(abs / 1e12, digits)} T`;
  if (abs >= 1e9) return `${sign}${sym}${formatDecimalEs(abs / 1e9, digits)} B`;
  if (abs >= 1e6) return `${sign}${sym}${formatDecimalEs(abs / 1e6, 1)} M`;
  if (abs >= 1e3) return `${sign}${sym}${formatDecimalEs(abs / 1e3, 1)} K`;
  return `${sign}${sym}${formatDecimalEs(abs, digits)}`;
}

export function formatPercentEs(
  value: number | null | undefined,
  digits = 1,
  signed = false,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = signed && value > 0 ? "+" : "";
  return `${sign}${formatDecimalEs(value, digits)}%`;
}

export function formatMultipleEs(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${formatDecimalEs(value, digits)}x`;
}

export function formatShortDateEs(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (!Number.isFinite(d.getTime())) return dateStr;
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
}
