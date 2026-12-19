/**
 * Genera el enlace universal de Trading 212 para abrir una acción/ETF
 * directamente en la app móvil (Universal Link / App Link) o en la web en escritorio.
 */
export function getTrading212InstrumentUrl(
  ticker: string,
  exchangeHint?: string | null
): string {
  const raw = ticker.trim().toUpperCase();
  if (!raw) return "https://www.trading212.com/trading-instruments/invest";

  // Sufijos internos de Trading 212 (ej. NVDA_US_EQ -> NVDA.US)
  if (raw.includes("_")) {
    const [base, country] = raw.split("_");
    if (base && country) {
      const mapped = country === "UK" || country === "GB" ? "UK" : country;
      return `https://www.trading212.com/trading-instruments/invest/${encodeURIComponent(base)}.${mapped}`;
    }
  }

  // Sufijos de mercado estilo Yahoo Finance (ej. SAP.DE, AIR.PA, IUSQ.DE)
  const dotIdx = raw.lastIndexOf(".");
  if (dotIdx > 0) {
    const base = raw.slice(0, dotIdx);
    const suffix = raw.slice(dotIdx + 1);
    const suffixMap: Record<string, string> = {
      US: "US",
      DE: "DE",
      L: "UK",
      AS: "NL",
      PA: "FR",
      MC: "ES",
      MI: "IT",
      SW: "CH",
      TO: "CA",
    };
    if (suffix.length === 1 && !suffixMap[suffix]) {
      return `https://www.trading212.com/trading-instruments/invest/${encodeURIComponent(raw)}.US`;
    }
    const mapped = suffixMap[suffix] || suffix;
    return `https://www.trading212.com/trading-instruments/invest/${encodeURIComponent(base)}.${mapped}`;
  }

  const normalized = raw.includes("-") ? raw.replace(/-/g, ".") : raw;
  const ex = (exchangeHint || "").toUpperCase();
  const countrySuffix =
    ex.includes("XETRA") || ex.includes("FRANKFURT")
      ? "DE"
      : ex.includes("LONDON") || ex.includes("LSE")
        ? "UK"
        : ex.includes("MADRID") || ex.includes("BME")
          ? "ES"
          : ex.includes("PARIS")
            ? "FR"
            : ex.includes("AMSTERDAM")
              ? "NL"
              : "US";

  return `https://www.trading212.com/trading-instruments/invest/${encodeURIComponent(normalized)}.${countrySuffix}`;
}
