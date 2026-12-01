import { Router } from "express";
import { isAddress } from "ethers";
import { z } from "zod";
import type { Db } from "../lib/db.ts";
import { itemStatus } from "./dto.ts";

const listQuery = z.object({
  status: z.enum(["open", "claimed", "approved", "cancelled"]).optional(),
  owner: z.string().refine((a) => isAddress(a), "invalid address").transform((a) => a.toLowerCase()).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.coerce.number().int().positive() });

// Every list/detail route includes the same relations so itemStatus() can derive the current state
// (claim / approval / cancellation rows are the source of truth - see dto.ts).
const withChildren = { claim: true, approval: true, cancellation: true } as const;

export function itemsRouter(db: Db) {
  const r = Router();

  // GET /api/items?status=open&owner=0x...&page=1&pageSize=20
  r.get("/", async (req, res) => {
    const q = listQuery.parse(req.query);
    const where = q.owner ? { owner: q.owner } : {};
    const [total, rows] = await Promise.all([
      db.item.count({ where }),
      db.item.findMany({
        where,
        orderBy: { id: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: withChildren,
      }),
    ]);
    const items = rows
      .map((it) => ({
        id: it.id,
        owner: it.owner,
        description: it.description,
        bountyWei: it.bountyWei,
        deadline: it.deadline,
        postedAt: it.postedAt,
        status: itemStatus(it),
        finder: it.claim?.finder ?? null,
      }))
      .filter((it) => !q.status || it.status === q.status);
    res.json({ page: q.page, pageSize: q.pageSize, total, items });
  });

  // GET /api/items/:id -> full detail incl. claim/approval/cancellation history
  r.get("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const it = await db.item.findUnique({ where: { id }, include: { ...withChildren, postedEvent: { select: { confirmed: true, txHash: true } } } });
    if (!it) {
      res.status(404).json({ error: `item ${id} not found` });
      return;
    }
    res.json({
      id: it.id,
      owner: it.owner,
      description: it.description,
      bountyWei: it.bountyWei,
      deadline: it.deadline,
      postedAt: it.postedAt,
      status: itemStatus(it),
      postedConfirmed: it.postedEvent.confirmed,
      postedTx: it.postedEvent.txHash,
      claim: it.claim ? { finder: it.claim.finder, note: it.claim.note, claimedAt: it.claim.claimedAt } : null,
      approval: it.approval ? { finder: it.approval.finder, bountyWei: it.approval.bountyWei, approvedAt: it.approval.approvedAt } : null,
      cancellation: it.cancellation ? { refundWei: it.cancellation.refundWei, cancelledAt: it.cancellation.cancelledAt } : null,
    });
  });

  return r;
}
