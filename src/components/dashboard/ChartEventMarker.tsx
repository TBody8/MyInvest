import { EVENT_COLORS } from "@/lib/chartEvents";

type Event = { type: keyof typeof EVENT_COLORS; label: string };

/** One position, even when several kinds of movement share the same bucket.
 * Equal-colour sectors represent types, not their monetary proportions.
 */
export default function ChartEventMarker({ cx, cy, events }: { cx?: number; cy?: number; events: Event[] }) {
  if (cx == null || cy == null || !events.length) return null;
  const types = (["DEPOSIT", "BUY", "SELL"] as const).filter(type => events.some(event => event.type === type));
  const radius = types.length > 1 ? 7 : 5.5;
  return <g data-chart-event-marker="" data-cx={cx} data-cy={cy} role="img"
    aria-label={events.map(event => event.label).join("; ")}>
    <title>{events.map(event => event.label).join("\n")}</title>
    {types.length === 1 ? <circle data-event-type={types[0]} cx={cx} cy={cy} r={radius} fill={EVENT_COLORS[types[0]]} /> :
      types.map((type, index) => {
        const angle = (n: number) => n / types.length * Math.PI * 2 - Math.PI / 2;
        const start = angle(index), end = angle(index + 1);
        return <path key={type} data-event-type={type} fill={EVENT_COLORS[type]}
          d={`M ${cx} ${cy} L ${cx + radius * Math.cos(start)} ${cy + radius * Math.sin(start)} A ${radius} ${radius} 0 0 1 ${cx + radius * Math.cos(end)} ${cy + radius * Math.sin(end)} Z`} />;
      })}
    <circle cx={cx} cy={cy} r={radius} fill="none" stroke="#080b11" strokeWidth={2} />
  </g>;
}
