// Idempotent event ingestion + projection into read-models.
// Safe to call many times with the same log (webhook retries, reconciler re-scans).
import type { Db } from "../lib/db.ts";
import { logger } from "../lib/logger.ts";
import type { DecodedLog } from "./decode.ts";

export type IngestSource = "WEBHOOK" | "RECONCILER";
export type IngestResult = "applied" | "deferred";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

export async function ingest(db: Db, ev: DecodedLog, source: IngestSource): Promise<IngestResult> {
  return db.$transaction(async (tx) => {
    const existing = await tx.chainEvent.findUnique({ where: { id: ev.id } });
    if (existing && existing.blockHash !== ev.blockHash) {
      // Same tx re-included in a different block after a reorg: drop the stale version (cascades to read-models).
      await tx.chainEvent.delete({ where: { id: ev.id } });
    }
    const confirmed = source === "RECONCILER";
    await tx.chainEvent.upsert({
      where: { id: ev.id },
      create: {
        id: ev.id,
        eventName: ev.name,
        blockNumber: ev.blockNumber,
        blockHash: ev.blockHash,
        blockTimestamp: new Date(ev.blockTimestamp * 1000),
        txHash: ev.txHash,
        logIndex: ev.logIndex,
        args: ev.args,
        source,
        confirmed,
      },
      update: confirmed ? { confirmed: true } : {},
    });
    return project(tx, ev);
  });
}

async function project(tx: Tx, ev: DecodedLog): Promise<IngestResult> {
  switch (ev.name) {
    case "ItemPosted": {
      const a = ev.args;
      const data = {
        owner: a.owner,
        description: a.description,
        bountyWei: a.bounty,
        deadline: new Date(a.deadline * 1000),
        postedAt: new Date(ev.blockTimestamp * 1000),
        postedEventId: ev.id,
      };
      await tx.item.upsert({ where: { id: a.itemId }, create: { id: a.itemId, ...data }, update: data });
      return "applied";
    }
    case "ItemClaimed": {
      if (!(await tx.item.findUnique({ where: { id: ev.args.itemId } }))) return defer(ev);
      await tx.claim.upsert({
        where: { id: ev.id },
        create: { id: ev.id, itemId: ev.args.itemId, finder: ev.args.finder, note: ev.args.note, claimedAt: new Date(ev.blockTimestamp * 1000) },
        update: {},
      });
      return "applied";
    }
    case "ClaimApproved": {
      if (!(await tx.item.findUnique({ where: { id: ev.args.itemId } }))) return defer(ev);
      await tx.approval.upsert({
        where: { id: ev.id },
        create: { id: ev.id, itemId: ev.args.itemId, finder: ev.args.finder, bountyWei: ev.args.bounty, approvedAt: new Date(ev.blockTimestamp * 1000) },
        update: {},
      });
      return "applied";
    }
    case "ItemCancelled": {
      if (!(await tx.item.findUnique({ where: { id: ev.args.itemId } }))) return defer(ev);
      await tx.cancellation.upsert({
        where: { id: ev.id },
        create: { id: ev.id, itemId: ev.args.itemId, refundWei: ev.args.refund, cancelledAt: new Date(ev.blockTimestamp * 1000) },
        update: {},
      });
      return "applied";
    }
  }
}

function defer(ev: DecodedLog): IngestResult {
  // The parent record this event refers to is not indexed yet - out-of-order delivery.
  // The raw event is stored; the reconciler re-applies it when it processes the block range in order.
  logger.warn({ event: ev.name, id: ev.id, args: ev.args }, "projection deferred: parent record not indexed yet");
  return "deferred";
}
