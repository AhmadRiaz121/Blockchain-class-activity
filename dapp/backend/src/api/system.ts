import { Router } from "express";
import { env } from "../config/env.ts";
import type { ChainReader } from "../lib/chain.ts";
import type { Db } from "../lib/db.ts";

export function systemRouter(db: Db, chain: ChainReader, getLastConfirmedBlock: () => Promise<number>) {
  const r = Router();

  // Liveness: the process is up.
  r.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Readiness: dependencies reachable (use for load balancers / orchestrators).
  r.get("/ready", async (_req, res) => {
    const withTimeout = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 5_000))]);
    const [dbOk, head] = await Promise.allSettled([withTimeout(db.$queryRaw`SELECT 1`), withTimeout(chain.getBlockNumber())]);
    const ok = dbOk.status === "fulfilled" && head.status === "fulfilled";
    res.status(ok ? 200 : 503).json({ ok, database: dbOk.status === "fulfilled", rpc: head.status === "fulfilled" });
  });

  // GET /api/stats -> global numbers + indexer sync status
  r.get("/api/stats", async (_req, res) => {
    const [totalItems, openCount, claimedCount, approvedCount, cancelledCount, paidOutItems, lastConfirmedBlock, head] = await Promise.all([
      db.item.count(),
      db.item.count({ where: { claim: null, approval: null, cancellation: null } }),
      db.item.count({ where: { claim: { isNot: null }, approval: null } }),
      db.item.count({ where: { approval: { isNot: null } } }),
      db.item.count({ where: { cancellation: { isNot: null } } }),
      db.approval.findMany({ select: { bountyWei: true } }), // bountyWei is text (uint256) - sum in JS below
      getLastConfirmedBlock(),
      chain.getBlockNumber().catch(() => null),
    ]);
    const totalBountyPaidWei = paidOutItems.reduce((sum, a) => sum + BigInt(a.bountyWei), 0n).toString();
    res.json({
      totalItems,
      open: openCount,
      claimed: claimedCount,
      approved: approvedCount,
      cancelled: cancelledCount,
      totalBountyPaidWei,
      chainId: env.chainId,
      contract: env.contractAddress,
      sync: { lastConfirmedBlock, chainHead: head, lagBlocks: head === null ? null : head - lastConfirmedBlock, webhookEnabled: env.webhookEnabled },
    });
  });

  return r;
}
