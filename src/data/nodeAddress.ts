import { createHash } from "node:crypto";

// A NODE'S WALLET ADDRESS, DERIVED FROM ITS PEER ID (2026-12-03, Supply Task 19 fix round). SERVER-SIDE ONLY
// (it hashes with node:crypto; the `/api/node-names` route computes it and ships the result).
// The rule, from Tessellation v3.6.2:
//   · `security/key/package.scala`, `PublicKeyHexPrefix = "3056301006072a8648ce3d020106052b8104000a03420004"`:
//     the X.509 (PKCS) header of a secp256k1 key, ending in the 04 of an uncompressed point;
//   · `schema/address.scala`, `Address.fromBytes(publicKey.getEncoded)`: sha256 the prefixed key,
//     base58 the digest, keep its last 36 characters, and the parity is the sum of the decimal digits
//     in those 36 characters mod 9 — "DAG" + parity + the 36 characters.
// A peer id is the 128 hex characters of the point without its leading 04, so the key's encoding is
// the prefix followed by the peer id's bytes. Pure; null for a malformed id.

const PREFIX = "3056301006072a8648ce3d020106052b8104000a03420004";
const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58(bytes: Uint8Array): string {
  let n = BigInt("0x" + Buffer.from(bytes).toString("hex"));
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

export function addressOfPeerId(peerId: string): string | null {
  if (!/^[0-9a-fA-F]{128}$/.test(peerId)) return null;
  const digest = createHash("sha256").update(Buffer.from(PREFIX + peerId, "hex")).digest();
  const end = base58(digest).slice(-36);
  const parity = [...end].reduce((a, c) => (c >= "0" && c <= "9" ? a + Number(c) : a), 0) % 9;
  return `DAG${parity}${end}`;
}
