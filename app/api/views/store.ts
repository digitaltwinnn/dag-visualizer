// The Upstash client behind ONE narrow interface for the visitor-counts family (`views:`), so the
// counting route, the cron and their tests share an in-memory fake (`fakeViewsStore.ts`).
// Same client pattern as `app/api/notes/store.ts`: REST, the marketplace env vars, automatic
// deserialization OFF (every value is a raw string).
// A beacon is one HINCRBY of its visitor's field in the day's hash: atomic on the server, so
// concurrent beacons lose nothing. Every value is a decimal string, as Redis returns it.
// With deserialization off the client does not shape replies: HGETALL comes back as the raw flat
// array [field, value, ...] (and [] for a missing key), so `recordOfPairs` builds the record.
import { Redis } from "@upstash/redis";

export interface ViewsStore {
  /** One MULTI: HINCRBY hash field 1, EXPIRE hash ttl. */
  countVisitor(hash: string, field: string, ttlS: number): Promise<void>;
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
    async countVisitor(hash, field, ttlS) {
      const tx = r.multi();
      tx.hincrby(hash, field, 1);
      tx.expire(hash, ttlS);
      await tx.exec();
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
