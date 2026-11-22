import { dateInZone } from "./calendarTime";

export interface EarningsCall {
  id: string;
  ticker: string;
  name: string;
  startsAt: string;
  exchange: string;
  fiscalPeriod?: string;
}
export interface EarningsWeek {
  days: string[];
  events: EarningsCall[];
  updatedAt: string;
}

/** Only call timestamps with explicit offsets, not earnings release dates. */
export function normalizeCalls(rows: unknown[], days: string[]): EarningsCall[] {
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  const events: EarningsCall[] = [];
  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    if (typeof row.conference_date !== "string"
      || !/T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.conference_date)
      || !Number.isFinite(Date.parse(row.conference_date))
      || typeof row.symbol !== "string" || !/^[A-Za-z0-9.^:_-]{1,40}$/.test(row.symbol)
      || typeof row.companyName !== "string" || !row.companyName.trim()) continue;
    const startsAt = new Date(row.conference_date).toISOString();
    if (!days.includes(dateInZone(startsAt))) continue;
    const name = row.companyName.trim().slice(0, 240);
    const fiscalPeriod = [row.year, row.quarter].filter(v => typeof v === "string" || typeof v === "number").join(" ");
    const exchange = typeof row.exchange === "string" ? row.exchange.trim().toUpperCase() : "";
    const ticker = row.symbol.toUpperCase();
    const id = `${exchange}:${ticker}:${startsAt}:${fiscalPeriod}`;
    const identity = `${name.toLowerCase()}:${row.year}:${row.quarter}:${startsAt}`;
    if (seen.has(identity) || seenIds.has(id)) continue;
    seen.add(identity);
    seenIds.add(id);
    events.push({ id, name, ticker, exchange, startsAt, fiscalPeriod });
  }
  return events.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.name.localeCompare(b.name));
}

export async function loadEarningsWeek(days: string[]): Promise<EarningsWeek> {
  // Public calendar page data: includes real conference_date offsets, globally,
  // not a portfolio-derived list. Adjacent pages overlap; normalize/deduplicate.
  const pages = await Promise.all(days.map(async day => {
    const url = `https://earningscall.biz/page-data/calendar/${day.replaceAll("-", "/")}/page-data.json`;
    const response = await fetch(url, { signal: AbortSignal.timeout(20000), cache: "no-store" });
    if (!response.ok) throw new Error(`Earnings calendar HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > 3_000_000) throw new Error("Calendar response too large");
    const body = JSON.parse(text);
    const rows = body?.result?.pageContext?.earningsCalendar;
    if (!Array.isArray(rows)) throw new Error("Unrecognized earnings calendar");
    return rows;
  }));
  return { days, events: normalizeCalls(pages.flat(), days), updatedAt: new Date().toISOString() };
}
