import prisma from "./db";

interface Snapshot<T> { data: T; timestamp: number }
const memory = new Map<string, Snapshot<unknown>>();
const pending = new Map<string, Promise<unknown>>();

export async function readFundamentalsCache<T>(key: string): Promise<Snapshot<T> | null> {
  const cached = memory.get(key);
  if (cached) return cached as Snapshot<T>;
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: `fundamentals-cache:${key}` } });
    if (!row) return null;
    const parsed = JSON.parse(row.value);
    if (!Number.isFinite(parsed.timestamp) || !parsed.data) return null;
    return parsed as Snapshot<T>;
  } catch { return null; }
}

/** One provider request per key even if several browser tabs ask together. */
export async function refreshFundamentalsCache<T>(key: string, load: () => Promise<T>): Promise<T> {
  const running = pending.get(key);
  if (running) return running as Promise<T>;
  const request = (async () => {
    const data = await load();
    const snapshot = { data, timestamp: Date.now() };
    if (memory.size >= 200) memory.delete(memory.keys().next().value!);
    memory.set(key, snapshot);
    try {
      await prisma.appSetting.upsert({ where: { key: `fundamentals-cache:${key}` },
        create: { key: `fundamentals-cache:${key}`, value: JSON.stringify(snapshot) },
        update: { value: JSON.stringify(snapshot) } });
    } catch (error) { console.warn("[Fundamentals cache] No se pudo persistir", error instanceof Error ? error.message : "Error"); }
    return data;
  })();
  pending.set(key, request);
  try { return await request; }
  finally { pending.delete(key); }
}
