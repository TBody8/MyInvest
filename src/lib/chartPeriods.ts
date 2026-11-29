import type { Timeframe } from "../types/trading212";

/** Calendar months, clamped to the last day of the target month (not 180 days). */
export function sixMonthsAgo(now: Date): Date {
  const start = new Date(now);
  const day = start.getDate();
  start.setDate(1);
  start.setMonth(start.getMonth() - 6);
  start.setDate(Math.min(day, new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()));
  start.setHours(0, 0, 0, 0);
  return start;
}

export function dailyWindowDays(timeframe: Timeframe, now = new Date()): number {
  if (timeframe === "W") return 7;
  if (timeframe === "6M") return Math.ceil((now.getTime() - sixMonthsAgo(now).getTime()) / 86400_000);
  if (timeframe === "Y") return 365;
  return 30;
}
