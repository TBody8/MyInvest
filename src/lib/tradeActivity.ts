import type { ChartEvent } from "@/types/trading212";
import type { DatedRevolutTrade } from "./revolutAccounting";

/** Executed trades only; never infer a trade from current positions or quotes. */
export function buildTradeActivity(t212: ChartEvent[], revolut: DatedRevolutTrade[]): ChartEvent[] {
  const executions: ChartEvent[] = [
    ...t212.filter(event => (event.type === "BUY" || event.type === "SELL") && Number.isFinite(event.timestamp)),
    ...revolut.flatMap((trade, index) => {
      if (!Number.isFinite(trade.timestamp) || !Number.isFinite(trade.totalEur) || trade.totalEur <= 0
        || (trade.type !== "BUY" && trade.type !== "SELL")) return [];
      return [{
        id: `REVOLUT:${trade.ticker}:${trade.date}:${trade.type}:${index}`,
        broker: "REVOLUT" as const,
        type: trade.type,
        timestamp: trade.timestamp,
        label: `${trade.type === "SELL" ? "Venta" : "Compra"} ${trade.ticker} · ${trade.totalEur.toLocaleString("es-ES", { style: "currency", currency: "EUR" })} · ${trade.date}`,
      }];
    }),
  ];
  return [...new Map(executions.map(event => [event.id, event])).values()]
    .sort((a, b) => b.timestamp - a.timestamp || a.id.localeCompare(b.id));
}
