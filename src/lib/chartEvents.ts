import type { ChartEvent, ChartPoint, Timeframe } from "@/types/trading212";

export const EVENT_COLORS = { DEPOSIT: "#1e40af", BUY: "#10b981", SELL: "#f43f5e" } as const;

/** Attach all operations, never replacing another event in the same bucket.
 * Weekend events use the next visible day (or last point), retaining their
 * actual execution date in the label. No synthetic valuations are introduced.
 */
export function attachChartEvents(points: ChartPoint[], events: ChartEvent[], timeframe: Timeframe, now = Date.now()): ChartPoint[] {
  const result = points.map(({ tradeEvent: _old, tradeEvents: _events, ...point }) => ({ ...point, tradeEvents: [] as ChartEvent[] }));
  if (!result.length) return result;
  const dateKey = (ms: number) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${d.getMonth()}${timeframe === "Y" || timeframe === "ALL" ? "" : `-${d.getDate()}`}`;
  };
  const first = result[0].timestamp;
  const last = result[result.length - 1].timestamp;
  if (first == null || last == null) return result;
  const seen = new Set<string>();
  for (const event of [...events].sort((a, b) => a.timestamp - b.timestamp)) {
    if (seen.has(event.id) || !Number.isFinite(event.timestamp) || event.timestamp > now) continue;
    seen.add(event.id);
    let index = result.findIndex(p => dateKey(p.timestamp!) === dateKey(event.timestamp));
    if (timeframe === "D") {
      if (dateKey(event.timestamp) !== dateKey(last)) continue;
      index = result.findIndex(p => p.timestamp! >= event.timestamp);
      if (index < 0) index = result.length - 1;
    } else if (index < 0) {
      if (event.timestamp < first) continue;
      index = result.findIndex(p => p.timestamp! >= event.timestamp);
      if (index < 0) index = result.length - 1;
    }
    result[index].tradeEvents.push(event);
  }
  return result;
}
