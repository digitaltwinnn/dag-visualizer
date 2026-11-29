// TEST-ONLY in-memory ViewsStore (like app/api/trends/fakeStore.ts): never imported by app code.
// Counters are numbers, hashes Record<string,string> (HINCRBY stores decimal strings, as Redis
// returns them), lists arrays.
import type { ViewsStore } from "./store";

export function fakeViewsStore(): ViewsStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async countVisitor(hash, field) {
      const h = (data.get(hash) as Record<string, string> | undefined) ?? {};
      data.set(hash, { ...h, [field]: String((Number(h[field]) || 0) + 1) });
    },
    async hset(key, map) {
      data.set(key, { ...((data.get(key) as Record<string, string> | undefined) ?? {}), ...map });
    },
    async hgetall(key) {
      const h = data.get(key) as Record<string, string> | undefined;
      return h ? { ...h } : null;
    },
    async claim(key) {
      if (data.has(key)) return false;
      data.set(key, "1");
      return true;
    },
    async incr(key) {
      const n = ((data.get(key) as number | undefined) ?? 0) + 1;
      data.set(key, n);
      return n;
    },
    async rpush(key, value) {
      const l = (data.get(key) as string[] | undefined) ?? [];
      l.push(value);
      data.set(key, l);
    },
  };
}
