import { randomUUID } from "crypto";
import type { AnalysisSnapshot, AnalysisTurn, SavedThesis } from "@/types/fundamentalAnalysis";

export type AnalystSession = {
  id: string;
  snapshot: AnalysisSnapshot;
  turns: AnalysisTurn[];
  thesis?: SavedThesis;
  model: string;
  expiresAt: number;
  busy: boolean;
};
// Hot cache and per-process lock. Durable copies live in a separate private
// namespace, not in the provider's shared financial-data cache.
const sessions = new Map<string, AnalystSession>();
let hourStart = Date.now();
let calls = 0;
let active = 0;
export const ANALYST_RETENTION_MS = 30 * 24 * 60 * 60_000;

export function reserveAnalystCall() {
  if (Date.now() - hourStart > 60 * 60_000) { hourStart = Date.now(); calls = 0; }
  for (const [id, session] of sessions) if (session.expiresAt < Date.now()) sessions.delete(id);
  if (calls >= 60 || active >= 3) throw new Error("AI_LOCAL_LIMIT");
  calls++; active++;
  let released = false;
  return () => { if (!released) { active--; released = true; } };
}

export function createAnalystSession(snapshot: AnalysisSnapshot): AnalystSession {
  if (sessions.size >= 100) {
    const idle = [...sessions].find(([, value]) => !value.busy);
    if (idle) sessions.delete(idle[0]);
  }
  const session = { id: randomUUID(), snapshot, turns: [], model: "", expiresAt: Date.now() + ANALYST_RETENTION_MS, busy: true };
  sessions.set(session.id, session);
  return session;
}
export function getAnalystSession(id: string) {
  const session = sessions.get(id);
  if (!session || session.expiresAt < Date.now()) { sessions.delete(id); return null; }
  return session;
}
export function removeAnalystSession(id: string) { sessions.delete(id); }
export function rememberAnalystSession(session: AnalystSession) {
  // Concurrent restores must share one lock/turn array.
  const existing = getAnalystSession(session.id);
  if (existing) return existing;
  if (sessions.size >= 100) {
    const idle = [...sessions].find(([, value]) => !value.busy);
    if (idle) sessions.delete(idle[0]);
  }
  sessions.set(session.id, session);
  return session;
}
