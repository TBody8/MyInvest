export const CALENDAR_ZONE = "Europe/Madrid";

export function dateInZone(value: Date | string, timeZone = CALENDAR_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

export function timeInZone(value: Date | string, timeZone = CALENDAR_ZONE): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(value));
}

export function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function currentWeek(now = new Date(), timeZone = CALENDAR_ZONE): string[] {
  const today = dateInZone(now, timeZone);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const monday = addCalendarDays(today, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addCalendarDays(monday, i));
}

/** Resolve a published local clock time with DST, never using the server's zone. */
export function localTimeToISO(date: string, time: string, timeZone: string): string {
  const target = new Date(`${date}T${time}:00Z`).getTime();
  let instant = target;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(instant));
    const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
    const displayed = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
    instant += target - displayed;
  }
  return new Date(instant).toISOString();
}
