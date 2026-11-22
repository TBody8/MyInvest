import { addCalendarDays, localTimeToISO } from "./calendarTime";

export type CatalystType = "FED" | "ECB" | "CPI";
export interface MacroEvent {
  id: string;
  kind: CatalystType;
  name: string;
  date: string;
  startsAt: string | null;
  expiresAt: string;
  sourceUrl: string;
}
export interface MacroCalendar {
  events: MacroEvent[];
  unavailable: CatalystType[];
  updatedAt: string;
}
const SOURCES: Record<CatalystType, string> = {
  FED: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm",
  ECB: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html",
  CPI: "https://www.bls.gov/schedule/news_release/bls.ics",
};
const text = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/\s+/g, " ").trim();
function dateOnly(kind: CatalystType, date: string, name: string, zone: string): MacroEvent {
  return { id: `${kind}:${date}`, kind, name, date, startsAt: null,
    expiresAt: localTimeToISO(addCalendarDays(date, 1), "00:00", zone), sourceUrl: SOURCES[kind] };
}

export function parseFed(html: string): MacroEvent[] {
  const events: MacroEvent[] = [];
  const panels = [...html.matchAll(/(\d{4}) FOMC Meetings/g)];
  panels.forEach((panel, index) => {
    const year = panel[1];
    const body = html.slice(panel.index! + panel[0].length, panels[index + 1]?.index ?? html.length);
    for (const m of body.matchAll(/class="[^"]*fomc-meeting__month[^"]*"[^>]*>([\s\S]*?)<\/div>[\s\S]*?class="[^"]*fomc-meeting__date[^"]*"[^>]*>([\s\S]*?)<\/div>/g)) {
      const monthName = text(m[1]).split("/").at(-1)!.slice(0, 3).toLowerCase();
      const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(monthName) + 1;
      const range = text(m[2]).match(/(\d{1,2})\s*[-–]\s*(\d{1,2})/);
      if (!month || !range) continue; // Notation votes aren't scheduled decisions.
      const date = `${year}-${String(month).padStart(2, "0")}-${range[2].padStart(2, "0")}`;
      events.push(dateOnly("FED", date, "Decisión de tipos · FED", "America/New_York"));
    }
  });
  return events;
}

export function parseEcb(html: string): MacroEvent[] {
  return [...html.matchAll(/<dt\b[^>]*>\s*(\d{2})\/(\d{2})\/(\d{4})\s*<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)]
    .filter(m => /monetary policy meeting/i.test(text(m[4])) && !/non-monetary/i.test(text(m[4]))
      && /Day 2|followed by press conference/i.test(text(m[4])))
    .map(m => dateOnly("ECB", `${m[3]}-${m[2]}-${m[1]}`, "Decisión de tipos · BCE", "Europe/Berlin"));
}

export function parseCpi(ics: string): MacroEvent[] {
  const unfolded = ics.replace(/\r?\n[ \t]/g, "");
  const events: MacroEvent[] = [];
  for (const block of unfolded.split("BEGIN:VEVENT").slice(1)) {
    if (!/^SUMMARY:Consumer Price Index\s*$/mi.test(block) || /^STATUS:CANCELLED/mi.test(block)) continue;
    const start = block.match(/^DTSTART(?:;TZID=([^:\r\n]+))?:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?\s*$/mi);
    if (!start) continue;
    const date = `${start[2]}-${start[3]}-${start[4]}`;
    const zone = start[1] === "US-Eastern" ? "America/New_York" : start[1];
    if (!start[8] && !zone) continue; // Never treat floating timestamps as UTC.
    const startsAt = start[8] ? `${date}T${start[5]}:${start[6]}:${start[7]}Z`
      : localTimeToISO(date, `${start[5]}:${start[6]}`, zone!);
    events.push({ id: `CPI:${date}`, kind: "CPI", name: "Inflación EE. UU. · IPC", date,
      startsAt, expiresAt: startsAt, sourceUrl: SOURCES.CPI });
  }
  return events;
}

export function nextCatalysts(events: MacroEvent[], now = Date.now()): MacroEvent[] {
  return (["FED", "ECB", "CPI"] as const).flatMap(kind => {
    const next = events.filter(e => e.kind === kind && Date.parse(e.expiresAt) > now)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    return next ? [next] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadMacroCalendar(): Promise<MacroCalendar> {
  const parsers = { FED: parseFed, ECB: parseEcb, CPI: parseCpi };
  const results = await Promise.allSettled((Object.keys(SOURCES) as CatalystType[]).map(async kind => {
    const response = await fetch(SOURCES[kind], { signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (!response.ok) throw new Error(`Macro ${kind} HTTP ${response.status}`);
    const body = await response.text();
    if (body.length > 3_000_000) throw new Error("Macro calendar too large");
    const events = parsers[kind](body);
    if (!events.length) throw new Error(`Unrecognized ${kind} calendar`);
    return events;
  }));
  if (results.every(result => result.status === "rejected")) throw new Error("Macro calendars unavailable");
  return {
    events: results.flatMap(result => result.status === "fulfilled" ? result.value : []),
    unavailable: (["FED", "ECB", "CPI"] as const).filter((_, i) => results[i].status === "rejected"),
    updatedAt: new Date().toISOString(),
  };
}
