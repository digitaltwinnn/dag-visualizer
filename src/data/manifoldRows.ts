// A MINT RECIPIENT'S NODE (2026-12-03, Supply Task 19): a validator's reward address is matched to a
// node by the wallet address DERIVED from the node's peer id (`nodeAddress.ts`, computed on the server
// and carried by `/api/node-names`); one that matches no registered node stays a plain address, and
// nothing here guesses. The Supply records table reads it. Pure.

/** Reward address → the registered peer id whose derived wallet it is. */
export function peerByAddress(wallets: Readonly<Record<string, string>>): Map<string, string> {
  return new Map(Object.entries(wallets).map(([peer, address]) => [address, peer]));
}
