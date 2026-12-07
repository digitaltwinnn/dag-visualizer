import { describe, expect, it, vi } from "vitest";
import { SPAN_ORDINALS, readEpochPace } from "./pace";

const BE = "https://be.test";
const snap = (ordinal: number, epochProgress: number, timestamp: string) => ({ data: { ordinal, epochProgress, timestamp, hash: "h" } });
const NEW = snap(7_510_288, 1_083_000, "2026-12-07T19:16:05.219Z");
const OLD = snap(7_510_288 - SPAN_ORDINALS, 1_041_333, "2026-11-07T19:16:05.219Z");

describe("readEpochPace — the newest global and one ~30 days before it, from the block explorer", () => {
  it("reads the latest, then the one SPAN_ORDINALS before it, and states both marks", async () => {
    const getJson = vi.fn((url: string) => Promise.resolve(url.endsWith("/latest") ? NEW : OLD));
    const pace = await readEpochPace(getJson, BE);
    expect(getJson.mock.calls.map((c) => c[0])).toEqual([`${BE}/global-snapshots/latest`, `${BE}/global-snapshots/${7_510_288 - SPAN_ORDINALS}`]);
    expect(pace).toEqual({
      from: { ordinal: 7_510_288 - SPAN_ORDINALS, epoch: 1_041_333, ts: Date.parse("2026-11-07T19:16:05.219Z") },
      to: { ordinal: 7_510_288, epoch: 1_083_000, ts: Date.parse("2026-12-07T19:16:05.219Z") },
    });
  });
  it("throws on a snapshot without its epoch, and on marks that do not run forward (rule 10)", async () => {
    await expect(readEpochPace((u) => Promise.resolve(u.endsWith("/latest") ? NEW : { data: { ordinal: 1, timestamp: "2026-11-07T00:00:00Z" } }), BE)).rejects.toThrow();
    await expect(readEpochPace((u) => Promise.resolve(u.endsWith("/latest") ? NEW : snap(7_260_288, 1_090_000, "2026-11-07T00:00:00Z")), BE)).rejects.toThrow();
  });
});
