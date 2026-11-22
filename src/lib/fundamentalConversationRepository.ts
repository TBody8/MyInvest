import prisma from "./db";
import { ANALYST_RETENTION_MS, getAnalystSession, rememberAnalystSession, type AnalystSession } from "./fundamentalAnalysisSessions";

const PREFIX = "private-analyst-conversation-v1:";
const validId = (id: string) => /^[a-f0-9-]{36}$/i.test(id);

/** Server-owned snapshot/history only. Browser data is never restored as
 * financial evidence. Session UUID is an unguessable bearer capability, just
 * as on the existing chat endpoint; keep it out of logs and shared caches.
 */
export async function saveAnalystConversation(session: AnalystSession) {
  const value = JSON.stringify({ ...session, busy: false });
  await prisma.appSetting.upsert({
    where: { key: PREFIX + session.id },
    create: { key: PREFIX + session.id, value }, update: { value },
  });
  await prisma.appSetting.deleteMany({
    where: { key: { startsWith: PREFIX }, updatedAt: { lt: new Date(Date.now() - ANALYST_RETENTION_MS) } },
  });
}

export async function restoreAnalystConversation(id: string): Promise<AnalystSession | null> {
  if (!validId(id)) return null;
  const existing = getAnalystSession(id);
  if (existing) return existing;
  const row = await prisma.appSetting.findUnique({ where: { key: PREFIX + id } });
  if (!row) return null;
  try {
    const session = JSON.parse(row.value) as AnalystSession;
    if (session.id !== id || !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()
      || !session.snapshot?.id || !Array.isArray(session.turns) || session.turns.length > 20) {
      await deleteAnalystConversation(id);
      return null;
    }
    return rememberAnalystSession({ ...session, busy: false });
  } catch { return null; }
}

export async function deleteAnalystConversation(id: string) {
  if (validId(id)) await prisma.appSetting.deleteMany({ where: { key: PREFIX + id } });
}
