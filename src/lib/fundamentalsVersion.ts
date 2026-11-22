import { createHash } from "crypto";
import type { CompanyFundamentalsData } from "@/types/fundamentals";

/** Compare actual financial inputs, not fetch times. Order object keys so a
 * provider/cache serialization difference does not create a false change.
 */
export function fundamentalsVersion(data: CompanyFundamentalsData): string {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, stable(v)]));
    return value;
  };
  return createHash("sha256").update(JSON.stringify(stable({
    profile: data.profile, history: data.history, valuation: data.valuation,
    periodType: data.periodType, source: data.source,
  }))).digest("hex");
}
