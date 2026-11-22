const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function load(file, overrides = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(code, { exports, Date, Intl, Map, Set, Promise, AbortSignal, console, require, ...overrides });
  return exports;
}
const time = load("src/lib/calendarTime.ts");
const macro = load("src/lib/macroCalendar.ts", { require: () => time });
const calls = load("src/lib/earningsCalendar.ts", { require: () => time });

test("week is Monday-Sunday in Spain, including year and UTC boundaries", () => {
  const days = time.currentWeek(new Date("2026-01-04T23:30:00Z"));
  assert.equal(days[0], "2026-01-05"); // Monday in Madrid, still Sunday in UTC.
  assert.equal(days[6], "2026-01-11");
  assert.equal(time.currentWeek(new Date("2026-01-01T12:00:00Z"))[0], "2025-12-29");
});

test("published local times handle different US and European DST change dates", () => {
  assert.equal(time.localTimeToISO("2026-03-10", "08:30", "America/New_York"), "2026-03-10T12:30:00.000Z");
  assert.equal(time.timeInZone("2026-03-10T12:30:00Z"), "13:30");
  assert.equal(time.localTimeToISO("2026-11-10", "08:30", "America/New_York"), "2026-11-10T13:30:00.000Z");
  assert.equal(time.timeInZone("2026-11-10T13:30:00Z"), "14:30");
});

test("earnings calendar rejects missing/ambiguous hours and deduplicates public page overlap", () => {
  const days = time.currentWeek(new Date("2026-11-17T12:00:00Z"));
  const valid = { companyName: "Example Corp", symbol: "EX", exchange: "NYSE",
    conference_date: "2026-11-17T08:30:00-05:00", year: 2026, quarter: "Q3" };
  const events = calls.normalizeCalls([
    valid, valid, { ...valid, exchange: "NASDAQ" },
    { ...valid, conference_date: "2026-11-17" },
    { ...valid, conference_date: "2026-11-17T08:30:00" },
    { ...valid, conference_date: "invalid" },
    { ...valid, conference_date: "2026-11-23T08:30:00-05:00" },
  ], days);
  assert.equal(events.length, 1);
  assert.equal(events[0].startsAt, "2026-11-17T13:30:00.000Z");
});

test("calls land on the Spanish calendar day, not the provider date or server timezone", () => {
  const days = time.currentWeek(new Date("2026-11-17T12:00:00Z"));
  const events = calls.normalizeCalls([{ companyName: "Late Call", symbol: "LC", exchange: "NYSE",
    conference_date: "2026-11-22T23:00:00-05:00" }], days);
  assert.equal(events.length, 0); // Already next Monday in Spain.
});

test("UBSFY identical timestamp with different fiscal quarters has distinct stable keys", () => {
  const days = time.currentWeek(new Date("2026-11-19T12:00:00Z"));
  const q2 = { companyName: "Ubisoft Entmt Unsp/Adr", symbol: "UBSFY", exchange: "OTC",
    conference_date: "2026-11-19T12:15:00.000-05:00", year: "2027", quarter: "Q2" };
  const events = calls.normalizeCalls([q2, { ...q2, quarter: "Q1" }, { ...q2, companyName: "Ubisoft Entertainment" }, q2], days);
  assert.equal(events.length, 2);
  assert.equal(new Set(events.map(e => e.id)).size, 2);
  assert.ok(events.every(e => e.fiscalPeriod.startsWith("2027")));
});

test("weekly calendar fetches all seven days without portfolio filtering", async () => {
  const urls = [];
  const module = load("src/lib/earningsCalendar.ts", { require: () => time,
    fetch: async url => { urls.push(url); return { ok: true, text: async () => JSON.stringify({
      result: { pageContext: { earningsCalendar: [] } },
    }) }; },
  });
  const week = time.currentWeek(new Date("2026-11-17T12:00:00Z"));
  await module.loadEarningsWeek(week);
  assert.equal(urls.length, 7);
  assert.ok(urls.every(url => !url.includes("ticker") && !url.includes("symbol=")));
});

test("calendar schema failures do not become a successful empty calendar", async () => {
  const module = load("src/lib/earningsCalendar.ts", { require: () => time,
    fetch: async () => ({ ok: true, text: async () => "{}" }),
  });
  await assert.rejects(module.loadEarningsWeek(["2026-11-17"]), /Unrecognized/);
});

test("FED parser takes decision date, handles month/year sections and ignores notation votes", () => {
  const html = `2026 FOMC Meetings
    <div class="fomc-meeting__month"><strong>December</strong></div>
    <div class="fomc-meeting__date">8-9*</div>
    2027 FOMC Meetings
    <div class="fomc-meeting__month"><strong>Jan/Feb</strong></div>
    <div class="fomc-meeting__date">31-1</div>
    <div class="fomc-meeting__month">August</div>
    <div class="fomc-meeting__date">22 (notation vote)</div>`;
  const events = macro.parseFed(html);
  assert.equal(events.length, 2);
  assert.equal(events[0].date, "2026-12-09");
  assert.equal(events[1].date, "2027-02-01");
  assert.equal(events[0].startsAt, null); // No invented exact hour.
});

test("BCE parser excludes non-monetary meetings and day one", () => {
  const html = `<dt>16/12/2026</dt><dd>Governing Council: monetary policy meeting (Day 1)</dd>
    <dt>17/12/2026</dt><dd>Governing Council: monetary policy meeting (Day 2), followed by press conference</dd>
    <dt>25/11/2026</dt><dd>Governing Council: non-monetary policy meeting</dd>`;
  const events = macro.parseEcb(html);
  assert.equal(events.length, 1);
  assert.equal(events[0].date, "2026-12-17");
});

test("CPI uses ICS start timezone and ignores cancelled or unrelated releases", () => {
  const ics = `BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Consumer Price Index
DTSTART;TZID=US-Eastern:20261110T083000
END:VEVENT
BEGIN:VEVENT
SUMMARY:Real Earnings
DTSTART;TZID=US-Eastern:20261110T083000
END:VEVENT
BEGIN:VEVENT
SUMMARY:Consumer Price Index
DTSTART;TZID=US-Eastern:20261210T083000
STATUS:CANCELLED
END:VEVENT`;
  const events = macro.parseCpi(ics);
  assert.equal(events.length, 1);
  assert.equal(events[0].startsAt, "2026-11-10T13:30:00.000Z");
});

test("expired catalysts advance immediately, independent of provider cache age", () => {
  const events = macro.parseCpi(`BEGIN:VEVENT\nSUMMARY:Consumer Price Index\nDTSTART;TZID=US-Eastern:20261110T083000\nEND:VEVENT
BEGIN:VEVENT\nSUMMARY:Consumer Price Index\nDTSTART;TZID=US-Eastern:20261210T083000\nEND:VEVENT`);
  assert.equal(macro.nextCatalysts(events, Date.parse("2026-11-10T13:29:00Z"))[0].date, "2026-11-10");
  assert.equal(macro.nextCatalysts(events, Date.parse("2026-11-10T13:30:00Z"))[0].date, "2026-12-10");
});

test("macro fetch failures remain explicit, not replaced by stale rates or forecasts", async () => {
  const module = load("src/lib/macroCalendar.ts", { require: () => time,
    fetch: async url => ({
      ok: !url.includes("ecb"), status: url.includes("ecb") ? 503 : 200,
      text: async () => url.includes("federalreserve") ? `2026 FOMC Meetings
        <div class="fomc-meeting__month">December</div><div class="fomc-meeting__date">8-9</div>`
        : "BEGIN:VEVENT\nSUMMARY:Consumer Price Index\nDTSTART;TZID=US-Eastern:20261210T083000\nEND:VEVENT",
    }),
  });
  const data = await module.loadMacroCalendar();
  assert.equal(data.unavailable.join(","), "ECB");
  assert.equal(data.events.length, 2);
  assert.ok(data.events.every(event => !("expectedValue" in event) && !("marketProbability" in event)));
});

test("complete macro source outage is an error rather than an empty successful response", async () => {
  const module = load("src/lib/macroCalendar.ts", { require: () => time,
    fetch: async () => ({ ok: false, status: 503 }),
  });
  await assert.rejects(module.loadMacroCalendar(), /unavailable/);
});
