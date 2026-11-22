import { NextResponse } from "next/server";
import { loadMacroCalendar, type MacroCalendar } from "@/lib/macroCalendar";
import { readFundamentalsCache, refreshFundamentalsCache } from "@/lib/fundamentalsCache";

export const dynamic = "force-dynamic";

export async function GET() {
  const key = "macro-official-calendars-v1";
  try {
    const cached = await readFundamentalsCache<MacroCalendar>(key);
    // Keep the schedule, not only the next item: it can advance immediately at
    // expiry without waiting for the next provider refresh.
    const data = cached && Date.now() - cached.timestamp < (cached.data.unavailable.length ? 15 * 60_000 : 6 * 60 * 60_000)
      ? cached.data : await refreshFundamentalsCache(key, loadMacroCalendar);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Calendario no disponible" }, { status: 502 });
  }
}
