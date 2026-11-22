import { NextResponse } from "next/server";
import { currentWeek } from "@/lib/calendarTime";
import { loadEarningsWeek, type EarningsWeek } from "@/lib/earningsCalendar";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

export const dynamic = "force-dynamic";

export async function GET() {
  const days = currentWeek();
  const key = `earnings-calendar-v2:${days[0]}`;
  try {
    const cached = await readFundamentalsCache<EarningsWeek>(key);
    const data = cached && Date.now() - cached.timestamp < 15 * 60_000 ? cached.data
      : await refreshFundamentalsCache(key, () => loadEarningsWeek(days));
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Never stamp a failed refresh as new, or replace missing calls with samples.
    return NextResponse.json({ error: "Calendario no disponible" }, { status: 502 });
  }
}
