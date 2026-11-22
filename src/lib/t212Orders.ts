import type { ChartEvent } from "@/types/trading212";

/** History orders returns fills, including cancelled orders with no fill.
 * Only actual trade executions become markers. Never use today's FX.
 */
export function normalizeOrderFills(items: unknown[]): ChartEvent[] {
  const events = new Map<string, ChartEvent>();
  for (const item of items) {
    const { order, fill } = (item || {}) as {
      order?: { side?: string; ticker?: string; instrument?: { ticker?: string } };
      fill?: { id?: number | string; type?: string; quantity?: number; filledAt?: string; walletImpact?: { currency?: string; netValue?: number } };
    };
    if (!order || !fill || fill.type !== "TRADE" || fill.id == null
      || !["BUY", "SELL"].includes(order.side || "") || !fill.quantity
      || !Number.isFinite(Date.parse(fill.filledAt || ""))) continue;
    const ticker = (order.instrument?.ticker || order.ticker || "").split("_")[0];
    const amount = fill.walletImpact?.currency === "EUR" && Number.isFinite(fill.walletImpact.netValue)
      ? ` · ${Math.abs(fill.walletImpact!.netValue!).toLocaleString("es-ES", { style: "currency", currency: "EUR" })}` : "";
    const type = order.side as "BUY" | "SELL";
    const timestamp = Date.parse(fill.filledAt!);
    const id = `T212:fill:${fill.id}`;
    events.set(id, { id, type, timestamp, broker: "T212",
      label: `${type === "SELL" ? "Venta" : "Compra"} ${ticker}${amount} · ${new Date(timestamp).toLocaleString("es-ES")}` });
  }
  return [...events.values()].sort((a, b) => a.timestamp - b.timestamp);
}
