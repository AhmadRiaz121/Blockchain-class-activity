import { contractInterface, type RawLog } from "../lib/chain.ts";

export type AppEvent =
  | { name: "ItemPosted"; args: { itemId: number; owner: string; description: string; bounty: string; deadline: number } }
  | { name: "ItemClaimed"; args: { itemId: number; finder: string; note: string } }
  | { name: "ClaimApproved"; args: { itemId: number; finder: string; bounty: string } }
  | { name: "ItemCancelled"; args: { itemId: number; refund: string } };

export type DecodedLog = AppEvent & {
  id: string; // `${txHash}:${logIndex}`
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  txHash: string;
  logIndex: number;
};

/** Decode one of OUR four events; returns null for anything else. */
export function decodeLog(log: RawLog, blockTimestamp: number): DecodedLog | null {
  let parsed;
  try {
    parsed = contractInterface.parseLog({ topics: log.topics, data: log.data });
  } catch {
    return null;
  }
  if (!parsed) return null;

  const base = {
    id: `${log.transactionHash.toLowerCase()}:${log.logIndex}`,
    blockNumber: log.blockNumber,
    blockHash: log.blockHash.toLowerCase(),
    blockTimestamp,
    txHash: log.transactionHash.toLowerCase(),
    logIndex: log.logIndex,
  };
  const a = parsed.args;
  switch (parsed.name) {
    case "ItemPosted":
      return {
        ...base,
        name: "ItemPosted",
        args: {
          itemId: Number(a.itemId),
          owner: String(a.owner).toLowerCase(),
          description: String(a.description),
          bounty: a.bounty.toString(),
          deadline: Number(a.deadline),
        },
      };
    case "ItemClaimed":
      return {
        ...base,
        name: "ItemClaimed",
        args: { itemId: Number(a.itemId), finder: String(a.finder).toLowerCase(), note: String(a.note) },
      };
    case "ClaimApproved":
      return {
        ...base,
        name: "ClaimApproved",
        args: { itemId: Number(a.itemId), finder: String(a.finder).toLowerCase(), bounty: a.bounty.toString() },
      };
    case "ItemCancelled":
      return { ...base, name: "ItemCancelled", args: { itemId: Number(a.itemId), refund: a.refund.toString() } };
    default:
      return null;
  }
}
