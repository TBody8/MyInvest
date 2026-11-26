export const MONEY_PLAN_KEY = "money-plan:v1";

export type MoneyPlanEntry = {
  id: string;
  date: string;
  note: string;
  investCents: number;
  separateCashCents: number;
  reserveCents: number;
  shortSharesCents: number;
  shortCashCents: number;
  floorCents: number;
  convictionCents: number;
};

export type MoneyPlan = { version: number; entries: MoneyPlanEntry[] };
export const emptyMoneyPlan = (): MoneyPlan => ({ version: 0, entries: [] });
export const allocationFields = ["reserveCents", "shortSharesCents", "shortCashCents", "floorCents", "convictionCents"] as const;
const moneyFields = ["investCents", "separateCashCents", ...allocationFields] as const;

/** randomUUID is unavailable on non-secure LAN origins, but getRandomValues works there. */
export function newMoneyPlanId(random: {
  randomUUID?: () => string;
  getRandomValues: (array: Uint8Array) => Uint8Array;
} = crypto): string {
  if (typeof random.randomUUID === "function") return random.randomUUID();
  const bytes = random.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function targetAllocation(investCents: number) {
  const reserveCents = Math.round(investCents * 0.2);
  const shortCashCents = Math.round(investCents * 0.16);
  const longCents = investCents - reserveCents - shortCashCents;
  const floorCents = Math.round(longCents * 0.6);
  return {
    reserveCents,
    shortSharesCents: 0,
    shortCashCents,
    floorCents,
    convictionCents: longCents - floorCents,
  };
}

export function validateMoneyEntry(input: unknown): MoneyPlanEntry {
  if (!input || typeof input !== "object") throw new Error("Registro no válido.");
  const value = input as Record<string, unknown>;
  const entry = {} as MoneyPlanEntry;
  if (typeof value.id !== "string" || !/^[a-zA-Z0-9-]{8,80}$/.test(value.id)) throw new Error("Identificador no válido.");
  entry.id = value.id;
  if (typeof value.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)
    || !Number.isFinite(Date.parse(`${value.date}T00:00:00Z`))
    || new Date(`${value.date}T00:00:00Z`).toISOString().slice(0, 10) !== value.date
    || value.date > new Date().toISOString().slice(0, 10)) throw new Error("Fecha no válida.");
  entry.date = value.date;
  if (typeof value.note !== "string" || value.note.length > 120) throw new Error("Nota demasiado larga.");
  entry.note = value.note.trim();
  for (const field of moneyFields) {
    const amount = value[field];
    if (typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 0 || amount > 1_000_000_000)
      throw new Error(`Importe no válido: ${field}.`);
    entry[field] = amount;
  }
  if (entry.investCents + entry.separateCashCents === 0) throw new Error("Introduce un importe.");
  if (allocationFields.reduce((sum, field) => sum + entry[field], 0) !== entry.investCents)
    throw new Error("El reparto debe sumar exactamente el dinero destinado a invertir.");
  return entry;
}

export function parseMoneyPlan(raw?: string): MoneyPlan {
  if (!raw) return emptyMoneyPlan();
  const plan: unknown = JSON.parse(raw);
  if (!plan || typeof plan !== "object") throw new Error("Plan guardado no válido.");
  const value = plan as Record<string, unknown>;
  if (!Number.isSafeInteger(value.version) || (value.version as number) < 1 || !Array.isArray(value.entries) || value.entries.length > 500)
    throw new Error("Plan guardado no válido.");
  const entries = value.entries.map(validateMoneyEntry);
  if (new Set(entries.map(entry => entry.id)).size !== entries.length) throw new Error("Plan guardado no válido.");
  return { version: value.version as number, entries };
}
