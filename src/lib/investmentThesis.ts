import type { SavedThesis } from "@/types/fundamentalAnalysis";

export const THESIS_FIELDS = [
  ["reason", "Por qué me interesa", "Tu argumento de inversión, separado del precio de hoy."],
  ["advantage", "Ventaja que quieres comprobar", "Qué diferencia al negocio y qué evidencia respalda esa hipótesis."],
  ["watch", "Qué vigilar", "Hasta tres variables concretas y sus referencias."],
  ["invalidate", "Qué invalidaría tu tesis", "Condiciones que te harían revisar tu opinión."],
] as const;

export type ThesisFieldId = typeof THESIS_FIELDS[number][0];
export type ThesisNotes = Record<ThesisFieldId, string>;

export const EMPTY_THESIS_NOTES: ThesisNotes = {
  reason: "",
  advantage: "",
  watch: "",
  invalidate: "",
};

export const THESIS_KEY_PREFIX = "investment-thesis-v1:";
const MAX_FIELD_LEN = 4000;
const TICKER_RE = /^[A-Z0-9][A-Z0-9.-]{0,19}$/;

export function normalizeThesisTicker(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const clean = raw.trim().toUpperCase();
  if (!TICKER_RE.test(clean)) return null;
  return clean;
}

export function thesisSettingKey(ticker: string): string {
  return `${THESIS_KEY_PREFIX}${ticker.toUpperCase()}`;
}

export function hasAnyThesisNote(notes: ThesisNotes): boolean {
  return THESIS_FIELDS.some(([id]) => notes[id].trim().length > 0);
}

export function validateThesisNotes(raw: unknown): ThesisNotes {
  if (!raw || typeof raw !== "object") {
    throw new Error("Notas de tesis no válidas.");
  }
  const source = raw as Record<string, unknown>;
  const result = { ...EMPTY_THESIS_NOTES };
  for (const [id] of THESIS_FIELDS) {
    const val = source[id];
    if (typeof val !== "string") {
      throw new Error(`El campo "${id}" debe ser texto.`);
    }
    if (val.length > MAX_FIELD_LEN) {
      throw new Error(`El campo "${id}" supera el límite de ${MAX_FIELD_LEN} caracteres.`);
    }
    result[id] = val;
  }
  return result;
}

export function parseStoredThesis(raw: string | null | undefined): SavedThesis | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.updatedAt !== "string" || !Number.isFinite(Date.parse(parsed.updatedAt))) {
      return null;
    }
    const notes = validateThesisNotes(parsed.notes);
    return { notes, updatedAt: parsed.updatedAt };
  } catch {
    return null;
  }
}
