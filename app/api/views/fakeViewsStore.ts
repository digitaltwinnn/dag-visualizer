// TEST-ONLY in-memory ViewsStore (like app/api/trends/fakeStore.ts): never imported by app code.
// PF keys are Set<string>, counters numbers, hashes Record<string,string>, lists arrays.
import type { ViewsStore } from "./store";

export function fakeViewsStore(): ViewsStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    async count(uv, pv, member) {
      const s = (data.get(uv) as Set<string> | undefined) ?? new Set<string>();
      s.add(member);
      data.set(uv, s);
      data.set(pv, ((data.get(pv) as number | undefined) ?? 0) + 1);
    },
    async pfcount(key) {
      return ((data.get(key) as Set<string> | undefined)?.size) ?? 0;
    },
    async getCount(key) {
      return (data.get(key) as number | undefined) ?? 0;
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
