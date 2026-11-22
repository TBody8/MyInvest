export interface OwnershipPoint {
  date: string;
  managers: number | null;
  funds: number | null;
  shares: number | null;
  comparableSharesChangePct: number | null;
  combined: boolean;
  confidential: boolean;
}

export interface TopHolderItem {
  holder: string;
  shares: number;
  value: number;
  pctHeld: number;
  dateReported: string;
  pctChange: number;
  superinvestor?: string | null;
}

export interface OwnershipData {
  status: "available" | "not_configured" | "unavailable";
  source: string;
  retrievedAt: string;
  message?: string;
  warnings: string[];
  history: OwnershipPoint[];
  signals?: {
    date: string;
    institutionalPct: number | null;
    insidersPct?: number | null;
    institutionsCount?: number | null;
    topTenSharePct: number | null;
  };
  topHolders?: TopHolderItem[];
  superinvestors?: TopHolderItem[];
  mutualFunds?: TopHolderItem[];
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function rows(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function count(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
function reportDate(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-(03-31|06-30|09-30|12-31)$/.test(value) ? value : null;
}
function percentage(fraction: unknown): number | null {
  const n = finite(fraction);
  return n !== null && n >= 0 && n <= 1 ? n * 100 : null;
}

/** Sources are deliberately separate: fund series sit inside their advisers'
 * 13F books. Never add the counts, or count just the top-N holder list. */
export function normalizeOwnership(history: unknown, funds: unknown, signals: unknown): OwnershipData {
  const points = new Map<string, OwnershipPoint>();
  const point = (date: string) => {
    if (!points.has(date)) points.set(date, { date, managers: null, funds: null, shares: null,
      comparableSharesChangePct: null, combined: false, confidential: false });
    return points.get(date)!;
  };
  for (const raw of rows(record(history).data)) {
    const row = record(raw);
    const date = reportDate(row.reportDate);
    if (!date) continue;
    const p = point(date);
    p.managers = count(row.institutions);
    p.shares = count(row.totalShares);
    // Unknown completion state is not treated as a completed quarter.
    p.combined = row.isCombinedQuarter !== false;
    p.confidential = rows(row.confidentialFilers).length > 0;
    p.comparableSharesChangePct = !p.combined && !p.confidential ? finite(row.changePercent) : null;
  }
  for (const raw of rows(record(funds).fundQuarters)) {
    const row = record(raw);
    const date = reportDate(row.reportDate);
    if (!date) continue;
    const p = point(date);
    p.funds = count(record(row.total).seriesCount);
  }
  const current = record(record(signals).current);
  const signalDate = reportDate(current.reportDate);
  const sorted = [...points.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    status: sorted.some(p => p.managers !== null || p.funds !== null) ? "available" : "unavailable",
    source: "Equibles · SEC 13F / N-PORT", retrievedAt: new Date().toISOString(),
    warnings: [],
    history: sorted,
    ...(signalDate ? { signals: { date: signalDate, institutionalPct: percentage(current.institutionalOwnership),
      topTenSharePct: percentage(current.topTenHolderShare) } } : {}),
  };
}

export function managerChange(current: OwnershipPoint, previous?: OwnershipPoint): number | null {
  if (!previous || current.combined || previous.combined || current.confidential || previous.confidential
    || current.managers === null || previous.managers === null) return null;
  const currentDate = new Date(`${current.date}T00:00:00Z`);
  const previousDate = new Date(`${previous.date}T00:00:00Z`);
  if ((currentDate.getUTCFullYear() - previousDate.getUTCFullYear()) * 12
    + currentDate.getUTCMonth() - previousDate.getUTCMonth() !== 3) return null;
  return current.managers - previous.managers;
}
