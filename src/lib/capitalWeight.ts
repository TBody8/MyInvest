import type { T212Position } from "@/types/trading212";

/** EUR paid for an open holding, never its changing market valuation. */
export function positionCapital(position: T212Position): number {
  if (position.totalCost != null && Number.isFinite(position.totalCost) && position.totalCost >= 0) {
    return position.totalCost;
  }
  const estimatedCost = position.averagePrice * position.quantity;
  return Number.isFinite(estimatedCost) && estimatedCost > 0 ? estimatedCost : 0;
}

/** The denominator includes unassigned net contributions in T212, not just open holdings. */
export function capitalWeight(position: T212Position, contributed: number): number | null {
  if (!Number.isFinite(contributed) || contributed <= 0) return null;
  return positionCapital(position) / contributed * 100;
}
