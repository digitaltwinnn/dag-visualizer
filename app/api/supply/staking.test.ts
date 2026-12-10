import { describe, expect, it, vi } from "vitest";
import { readStakedRewards } from "./staking";

const LIVE = { asOfOrdinal: 7533388, totalDelegated: 895212570.917, totalLocked: 915716093.327, accruedRewards: 106806350.658, delegatorCount: 1751, positionCount: 4491, pendingWithdrawals: 17447408.723, pendingWithdrawalCount: 62, nextReleaseAt: "2026-12-10T15:37:08Z", capturedAt: "2026-12-10T08:00:46.757Z" };

describe("readStakedRewards — DAGScan's /stats/staking", () => {
  it("reads the accrued rewards, the locked principal, the ordinal and the capture time", async () => {
    const getJson = vi.fn(async () => LIVE);
    const r = await readStakedRewards(getJson, "https://x.test");
    expect(getJson).toHaveBeenCalledWith("https://x.test/stats/staking");
    expect(r).toEqual({ accrued: 106806350.658, locked: 915716093.327, asOfOrdinal: 7533388, at: Date.parse("2026-12-10T08:00:46.757Z") });
  });
  it("throws on a malformed answer rather than serving half a reading", async () => {
    for (const bad of [null, {}, { ...LIVE, accruedRewards: "1" }, { ...LIVE, totalLocked: -1 }, { ...LIVE, capturedAt: "soon" }, { ...LIVE, asOfOrdinal: undefined }]) {
      await expect(readStakedRewards(async () => bad)).rejects.toThrow("malformed");
    }
  });
});
