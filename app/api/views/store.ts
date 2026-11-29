// The Upstash client behind ONE narrow interface for the visitor-counts family (`views:`), so the
// counting route, the cron and their tests share an in-memory fake (`fakeViewsStore.ts`).
// Same client pattern as `app/api/notes/store.ts`: REST, the marketplace env vars, automatic
// deserialization OFF (every value is a raw string).
// This family alone uses PF commands, on the WRITE token (the read-only token refuses them;
// nothing reads this family on that token). Native PFADD is used, not `submitters/sketch.ts`,
// because beacons arrive concurrently and a GET/SET sketch would lose adds.
// With deserialization off the client does not shape replies: HGETALL comes back as the raw flat
// array [field, value, ...] (and [] for a missing key), so `recordOfPairs` builds the record.
import { Redis } from "@upstash/redis";

export interface ViewsStore {
  /** One MULTI: PFADD uv member, EXPIRE uv ttl, INCR pv, EXPIRE pv ttl. */
  count(uv: string, pv: string, member: string, ttlS: number): Promise<void>;
  pfcount(key: string): Promise<number>;
  /** A counter's value, 0 when absent. */
  getCount(key: string): Promise<number>;
  hset(key: string, map: Record<string, string>): Promise<void>;
  hgetall(key: string): Promise<Record<string, string> | null>;
  /** SET key "1" NX EX ttl: true when this call set it. */
  claim(key: string, ttlS: number): Promise<boolean>;
  /** INCR, then EXPIRE when ttlS is given; the new value. */
  incr(key: string, ttlS?: number): Promise<number>;
  rpush(key: string, value: string): Promise<void>;
}

/** A raw HGETALL reply (flat pairs, or an already-built object) as a record; null when empty or absent. */
export function recordOfPairs(raw: unknown): Record<string, string> | null {
  let out: Record<string, string>;
  if (Array.isArray(raw)) {
    out = {};
    for (let i = 0; i + 1 < raw.length; i += 2) out[String(raw[i])] = String(raw[i + 1]);
  } else if (raw && typeof raw === "object") {
    out = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, String(v)]));
  } else return null;
  return Object.keys(out).length ? out : null;
}

function client(): Redis {
  const url = process.env.UPSTASH_KV_REST_API_URL;
  const token = process.env.UPSTASH_KV_REST_API_TOKEN;
  if (!url || !token) throw new Error("Upstash env missing");
  return new Redis({ url, token, automaticDeserialization: false });
}

function wrap(r: Redis): ViewsStore {
  return {
    async count(uv, pv, member, ttlS) {
      const tx = r.multi();
      tx.pfadd(uv, member);
      tx.expire(uv, ttlS);
      tx.incr(pv);
      tx.expire(pv, ttlS);
      await tx.exec();
    },
    async pfcount(key) {
      return Number(await r.pfcount(key));
    },
    async getCount(key) {
      const v = await r.get<string>(key);
      const n = Number(v);
      return v == null || !Number.isFinite(n) ? 0 : n;
    },
    async hset(key, map) {
      await r.hset(key, map);
    },
    async hgetall(key) {
      return recordOfPairs(await r.hgetall(key));
    },
    async claim(key, ttlS) {
      return (await r.set(key, "1", { nx: true, ex: ttlS })) === "OK";
    },
    async incr(key, ttlS) {
      if (ttlS === undefined) return Number(await r.incr(key));
      const tx = r.multi();
      tx.incr(key);
      tx.expire(key, ttlS);
      const res = await tx.exec<[number, number]>();
      return Number(res[0]);
    },
    async rpush(key, value) {
      await r.rpush(key, value);
    },
  };
}

export function viewsStore(): ViewsStore {
  return wrap(client());
}
