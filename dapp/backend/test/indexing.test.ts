// End-to-end backend tests: Alchemy webhook -> PostgreSQL -> REST API, plus reconciler confirmation and reorg handling.
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { Reconciler } from "../src/indexer/reconciler.ts";
import { blockHash, db, encodeLog, FakeChain, now, resetDb, txHash, webhookDelivery } from "./helpers.ts";

const ALI = "0x00000000000000000000000000000000000000a1"; // item owner
const SARA = "0x00000000000000000000000000000000000000b2"; // finder

function setup() {
  const chain = new FakeChain();
  const reconciler = new Reconciler(db, chain, { deployBlock: 100, confirmations: 2, logChunkBlocks: 10, maxBlocksPerTick: 1000, intervalMs: 1000 });
  const app = createApp({ db, chain, getLastConfirmedBlock: () => reconciler.lastConfirmedBlock() });
  return { chain, reconciler, app };
}

const posted = (id: number, block: number, deadline = now() + 3600) =>
  encodeLog("ItemPosted", [id, ALI, "Black backpack near library", 1_000_000_000_000_000n, deadline], block);
const claimed = (id: number, block: number, logIndex = 0) => encodeLog("ItemClaimed", [id, SARA, "Found by the cafeteria"], block, logIndex);
const approved = (id: number, block: number, logIndex = 0) => encodeLog("ClaimApproved", [id, SARA, 1_000_000_000_000_000n], block, logIndex);
const cancelled = (id: number, block: number, logIndex = 0) => encodeLog("ItemCancelled", [id, 1_000_000_000_000_000n], block, logIndex);

async function deliver(app: ReturnType<typeof setup>["app"], id: string, block: number, logs: ReturnType<typeof encodeLog>[], hash?: string) {
  const { body, signature } = webhookDelivery(id, block, logs, hash);
  return request(app).post("/webhooks/alchemy").set("content-type", "application/json").set("x-alchemy-signature", signature).send(body);
}

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("Alchemy webhook ingestion", () => {
  it("indexes a posted item and serves it via the API", async () => {
    const { app } = setup();
    expect((await deliver(app, "whevt_1", 101, [posted(1, 101)])).status).toBe(200);

    const list = await request(app).get("/api/items?status=open");
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({ id: 1, owner: ALI, status: "open", bountyWei: "1000000000000000" });

    const detail = await request(app).get("/api/items/1");
    expect(detail.body).toMatchObject({ id: 1, owner: ALI, status: "open", claim: null, approval: null, cancellation: null });
  });

  it("moves an item through claimed -> approved and pays the finder", async () => {
    const { app } = setup();
    await deliver(app, "whevt_1", 101, [posted(1, 101)]);
    await deliver(app, "whevt_2", 102, [claimed(1, 102)]);

    let detail = await request(app).get("/api/items/1");
    expect(detail.body.status).toBe("claimed");
    expect(detail.body.claim).toMatchObject({ finder: SARA });

    await deliver(app, "whevt_3", 103, [approved(1, 103)]);
    detail = await request(app).get("/api/items/1");
    expect(detail.body.status).toBe("approved");
    expect(detail.body.approval).toMatchObject({ finder: SARA, bountyWei: "1000000000000000" });
  });

  it("cancels an unclaimed item and refunds the owner", async () => {
    const { app } = setup();
    await deliver(app, "whevt_1", 101, [posted(1, 101)]);
    await deliver(app, "whevt_2", 102, [cancelled(1, 102)]);

    const detail = await request(app).get("/api/items/1");
    expect(detail.body.status).toBe("cancelled");
    expect(detail.body.cancellation).toMatchObject({ refundWei: "1000000000000000" });

    const list = await request(app).get("/api/items?status=open");
    expect(list.body.total).toBe(0);
  });

  it("rejects forged deliveries", async () => {
    const { app } = setup();
    const { body } = webhookDelivery("whevt_x", 101, [posted(1, 101)]);
    const res = await request(app).post("/webhooks/alchemy").set("content-type", "application/json").set("x-alchemy-signature", "00".repeat(32)).send(body);
    expect(res.status).toBe(401);
    expect(await db.item.count()).toBe(0);
  });

  it("is idempotent: a retried delivery changes nothing", async () => {
    const { app } = setup();
    const logs = [posted(1, 101)];
    await deliver(app, "whevt_1", 101, logs);
    const again = await deliver(app, "whevt_1", 101, logs);
    expect(again.body).toEqual({ ok: true, duplicate: true });
    expect(await db.chainEvent.count()).toBe(1);
  });

  it("defers a claim that arrives before its item, and the reconciler repairs it", async () => {
    const { app, chain, reconciler } = setup();
    const post = posted(1, 101);
    const claim = claimed(1, 102);
    await deliver(app, "whevt_c", 102, [claim]); // out of order
    expect(await db.claim.count()).toBe(0);

    chain.logs = [post, claim];
    chain.head = 110;
    await reconciler.tick();
    expect(await db.claim.count()).toBe(1);
  });
});

describe("Reconciler", () => {
  it("backfills history from the deploy block and confirms events", async () => {
    const { chain, reconciler, app } = setup();
    chain.logs = [posted(1, 101), claimed(1, 105), approved(1, 130)];
    chain.head = 131; // confirmations = 2 -> safe head 129
    const r = await reconciler.tick();
    expect(r).toMatchObject({ from: 100, to: 129 });
    expect(await db.approval.count()).toBe(0); // block 130 not final yet
    expect(await db.chainEvent.count({ where: { confirmed: false } })).toBe(0);

    chain.head = 140;
    await reconciler.tick();
    const detail = await request(app).get("/api/items/1");
    expect(detail.body.status).toBe("approved");
  });

  it("removes a webhook claim that was reorged out of the canonical chain", async () => {
    const { app, chain, reconciler } = setup();
    const post = posted(1, 101);
    const orphanClaim = encodeLog("ItemClaimed", [1, SARA, "fork claim"], 105, 0, blockHash(105, "f")); // on a fork
    await deliver(app, "whevt_e", 101, [post]);
    await deliver(app, "whevt_o", 105, [orphanClaim], blockHash(105, "f"));
    expect((await request(app).get("/api/items/1")).body.status).toBe("claimed");

    chain.logs = [post]; // canonical chain: the claim never happened
    chain.head = 120;
    const r = await reconciler.tick();
    expect(r?.removed).toBe(1);
    expect((await request(app).get("/api/items/1")).body.status).toBe("open"); // derived status "un-happens" via cascade
  });

  it("ignores late webhook retries for blocks already finalized", async () => {
    const { app, chain, reconciler } = setup();
    chain.logs = [posted(1, 101)];
    chain.head = 150;
    await reconciler.tick(); // finalized up to 148
    await deliver(app, "whevt_late", 120, [encodeLog("ItemClaimed", [1, SARA, "late"], 120, 0, blockHash(120), txHash())]);
    expect(await db.claim.count()).toBe(0); // reconciler data is authoritative for finalized blocks
  });
});

describe("API validation", () => {
  it("returns 400 for invalid input and 404 for unknown resources", async () => {
    const { app } = setup();
    expect((await request(app).get("/api/items/abc")).status).toBe(400);
    expect((await request(app).get("/api/items?pageSize=1000")).status).toBe(400);
    expect((await request(app).get("/api/items?owner=not-an-address")).status).toBe(400);
    expect((await request(app).get("/api/items/999")).status).toBe(404);
    expect((await request(app).get("/api/nope")).status).toBe(404);
  });

  it("filters items by owner", async () => {
    const { app } = setup();
    await deliver(app, "whevt_1", 101, [posted(1, 101)]);
    await deliver(app, "whevt_2", 102, [encodeLog("ItemPosted", [2, SARA, "Blue umbrella", 2_000n, now() + 3600], 102)]);
    const list = await request(app).get(`/api/items?owner=${ALI}`);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].id).toBe(1);
  });
});
