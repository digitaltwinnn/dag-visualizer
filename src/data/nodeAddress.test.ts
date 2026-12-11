import { describe, expect, it } from "vitest";
import { addressOfPeerId } from "./nodeAddress";

// Real pairs: registry peer ids (`/node-params`, 2026-12-03) and the reward recipients they received in
// the fixture global `app/api/snapshot/fixtures/timetrigger-global.json`.
const PAIRS: [string, string][] = [
  ["a1730aa81cc0d8e9c9f9fa01c96817e182321e62bb0775cffa826a03771ed05d3d217feb2edc4a822daed9c8beaa0db872726e501742913981c4b0ce3f490441", "DAG0MiKaMdywByYKfegkiT4ir9LiirhyKa5gaozc"],
  ["b34e87be784c61fe0b3a93460fb923eccfd39edf7031127dbefe2546c45d7c70b17e90b8baf0e05125065da4206cbc36ff99cc33293aa232d8def138c31a2fd1", "DAG19oGbkpHy7ehgfppAESNBSPmrvqtSv5JzrQ7g"],
  ["787b1d5cd0d7010de974d3d8a964bb3b5026d4a52713f009e813cda4d486a781212110ff82a43dc725579024b3e95d431fe0987d965e85b9e2e8b92c23e29174", "DAG1S4GB22quHmDHMLKwhUvJ8zm5wHceSaJHB7Nf"],
  ["a887f6f40a37219ce0afb7336a7d33e083c8ba013f5cfc80c8e5a0ed8f6994180b86cff96c5f7254560e3b49992907d68d9be5dbb98f6ff62150af632fea5498", "DAG1iirZURSkebsFYk6BCBnkpq3qjcguhGN1TRDC"],
];

describe("addressOfPeerId", () => {
  it.each(PAIRS)("derives %s", (peerId, address) => {
    expect(addressOfPeerId(peerId)).toBe(address);
  });
  it("is null for a malformed id", () => {
    expect(addressOfPeerId("")).toBeNull();
    expect(addressOfPeerId("abc")).toBeNull();
    expect(addressOfPeerId("z".repeat(128))).toBeNull();
  });
});
