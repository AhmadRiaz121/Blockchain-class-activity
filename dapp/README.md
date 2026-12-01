# 🎒 Campus Lost & Found — DApp (Hardhat · Express · PostgreSQL · React, all TypeScript)

A complete, working decentralized app: a `LostAndFound` smart contract on **Sepolia** that holds an ETH **bounty** in escrow,
a backend that **listens** to the contract's events and stores them in **PostgreSQL**, and a **React** frontend that
reads everything from the backend while users sign transactions with **MetaMask**.

**The idea:** post a lost item with a bounty → anyone (except the poster) can claim it as the finder → the poster approves the
claim and the bounty is paid straight to the finder's wallet → if nobody claims it before the deadline, the poster can cancel and
get the bounty refunded.

```mermaid
flowchart LR
    U([User]) --> FE["React frontend<br/>(Vite, TanStack Query)"]
    FE -- "HTTP: all reads" --> BE["Express backend<br/>(API + indexer)"]
    BE <--> DB[("PostgreSQL<br/>(Prisma)")]
    FE -- "MetaMask signs writes" --> SC["LostAndFound contract<br/>(Sepolia)"]
    SC -- "events" --> AL["Alchemy webhook"]
    AL -- "POST /webhooks/alchemy" --> BE
    BE -- "eth_getLogs (reconciler)" --> SC
```
**Reads:** React → Express API → PostgreSQL. **Writes:** React → MetaMask signs → contract → event → backend → PostgreSQL.
The user's wallet signs every write (post / claim / approve / cancel), never the backend — the backend only ever *reads* the chain.

---

## Contents
1. [What's inside](#1-whats-inside) · 2. [Install](#2-install) · 3A. [Run locally (fast, free)](#3a-run-locally-fast-free--use-this-while-developing) ·
3B. [Run on Sepolia (the real thing)](#3b-run-on-sepolia-the-real-thing) · 4. [API](#4-api-reference) · 5. [How it stays correct](#5-how-it-stays-correct-optional-reading) ·
6. [Testing & CI](#6-testing--ci) · 7. [Deploying online](#7-deploying-online-bonus) · 8. [Troubleshooting](#8-troubleshooting) · 9. [Viva prep](#9-viva-prep)

## 1. What's inside

| Folder | Stack | What it does |
|---|---|---|
| `contracts/` | Hardhat 3 · Solidity | `LostAndFound.sol` (post/claim/approve/cancel, custom errors, events) · 17 tests · deployment · helper scripts |
| `backend/` | Express 5 · Prisma 7 · PostgreSQL · ethers | Webhook listener · indexer (decode → store) · reconciler · REST API · 11 tests |
| `frontend/` | React 19 · Vite · React Router · TanStack Query · ethers | Items list (filter by status) · item page (claim / approve / cancel) · "Post an item" · "My items" |
| `docker-compose.yml` | PostgreSQL 17 | `npm run db:up` |
| `.github/workflows/ci.yml` | GitHub Actions | Tests + typecheck + build |

Useful scripts (run them from this `dapp/` folder):

| Command | Does |
|---|---|
| `npm test` | Contract + backend + frontend tests (backend needs PostgreSQL) |
| `npm run typecheck` / `npm run build` | Type-check everything / production builds |
| `npm run chain` · `npm run deploy:local` · `npm run export:local` | Local blockchain workflow (3A) |
| `npm run deploy:sepolia` · `npm run export` · `npm run webhook:query` | Sepolia workflow (3B) |
| `npm run deploy:sepolia:reset` | Deploy a **changed** contract again (new address) |
| `npm run db:up` · `npm run db:migrate` · `npm run db:reset` | Start Docker Postgres · apply migrations · wipe the database (asks no questions!) |
| `npm run backend` · `npm run frontend` | Start the API (:4000) / the web app (:5173) |

## 2. Install
**Prerequisites** ([docs/01-setup.md](../docs/01-setup.md)): Node.js LTS (22.13+), **Git**, VS Code, MetaMask.
Database: **Docker Desktop** (`npm run db:up`) **or** a free cloud PostgreSQL at **neon.tech**.
```bash
cd dapp
npm install          # installs all three workspaces and generates the Prisma client
npm run test -w contracts   # ✅ 17 passing
```

---

## 3A. Run locally (fast, free): use this while developing

Everything runs on your laptop: a local blockchain (chain id 31337), no test ETH, no Alchemy, no ngrok.

**Terminal 1: local blockchain** (leave it running)
```bash
npm run chain
```
It prints 20 test accounts with 10,000 ETH each, plus their private keys (public test keys: **local use only**).

**Terminal 2: deploy + data**
```bash
npm run deploy:local          # deploy LostAndFound to the local chain
npm run export:local          # copy ABI + address into backend/ and frontend/
npm run db:up                 # PostgreSQL in Docker (or use a Neon URL below)
```
Create `backend/.env` from the example:
```bash
cp backend/.env.example backend/.env          # bash / PowerShell
copy backend\.env.example backend\.env        # Command Prompt
```
and set these lines in `backend/.env`:
```
DATABASE_URL="postgresql://voting:voting@localhost:5432/voting"    # or your Neon URL
RPC_URL="http://127.0.0.1:8545"
CONFIRMATIONS=0
LOG_CHUNK_BLOCKS=1000
```
```bash
npm run db:migrate            # create the tables (first run: `npm run db:migrate -- --name lostandfound`)
npm run backend               # http://localhost:4000 - log shows "backend started" then "indexer up to date"
```
**Terminal 3: the app**
```bash
npm run frontend              # http://localhost:5173
```
In the browser: **Connect wallet** → MetaMask offers to add **"Hardhat Local"** → approve. Import account **#0** to post an item
(MetaMask → account menu → *Add account / Import account* → paste the private key of Account #0 from terminal 1), and import
account **#1** in a second MetaMask profile (or just switch accounts) to claim it as the finder — the contract won't let the
poster claim their own item.

> Restarted `npm run chain`? The local chain starts empty. Run `deploy:local`, `export:local` and `npm run db:reset` again,
> and in MetaMask use *Settings → Advanced → Clear activity tab data* (otherwise MetaMask remembers old nonces).

---

## 3B. Run on Sepolia (the real thing)

**1. Keys** (from `dapp/contracts`): you need an **Alchemy** RPC URL ([docs/03-alchemy.md](../docs/03-alchemy.md)) and your practice wallet with
SepoliaETH. The Hardhat keystore is **shared by all your Hardhat projects**: if you already set a key in the session, skip it
(or add `--force` to replace it).
```bash
cd contracts
npx hardhat keystore set SEPOLIA_RPC_URL        # https://eth-sepolia.g.alchemy.com/v2/<YOUR_KEY>
npx hardhat keystore set SEPOLIA_PRIVATE_KEY    # practice wallet
cd ..
```
**2. Deploy + export**
```bash
npm run deploy:sepolia        # type y to confirm
npm run export                # ABI + address + deploy block -> backend & frontend
```

**3. Database + backend:** as in 3A, but in `backend/.env` use your **Alchemy** URL for `RPC_URL`, `CONFIRMATIONS=6` and `LOG_CHUNK_BLOCKS=10`
(Alchemy's free plan allows only 10 blocks per `eth_getLogs` request). Then `npm run db:migrate` and `npm run backend`.
Check http://localhost:4000/ready → `{"ok":true,"database":true,"rpc":true}`.

**4. Real-time events: Alchemy webhook (recommended).** Without it, the reconciler still finds every event, ~1–2 minutes later.
1. Terminal: `ngrok http 4000` → copy the `https://….ngrok-free.app` URL.
2. `npm run webhook:query` → copy the printed GraphQL query (it filters **your** contract and events).
3. Alchemy → **Webhooks** → **Create Webhook** → **Custom Webhook** → Ethereum **Sepolia** → URL `https://<ngrok>/webhooks/alchemy` → paste query → **Create**.
4. Copy the webhook's **Signing key** → `ALCHEMY_WEBHOOK_SIGNING_KEY` in `backend/.env` → restart the backend.
   Details & screenshots-in-words: [docs/03-alchemy.md §5](../docs/03-alchemy.md).

**5. Frontend:** `npm run frontend` → connect MetaMask (Sepolia) → post an item, switch accounts, claim it, switch back, approve it.
Each action appears within seconds as **pending** and becomes **final** after `CONFIRMATIONS` blocks.

**Changed the contract?** `npm run deploy:sepolia:reset` → `npm run export` → `npm run db:reset` → new webhook with the new query/key.

## 4. API reference

| Method & path | Returns |
|---|---|
| `GET /health` | `{ ok: true }` if the process is up |
| `GET /ready` | Database + RPC reachable? (`503` if not) |
| `GET /api/stats` | Counts by status + total bounty paid + indexer status (`lastConfirmedBlock`, `chainHead`, `lagBlocks`) |
| `GET /api/items?status=open\|claimed\|approved\|cancelled&owner=0x..&page&pageSize` | Paginated list, optionally filtered |
| `GET /api/items/:id` | Full detail: current status, claim, approval and cancellation history |
| `POST /webhooks/alchemy` | Alchemy webhook receiver (only if a signing key is configured) |

Errors: `400` invalid input (with details) · `401` bad webhook signature · `403` unknown webhook id · `404` not found · `429` too many requests · `500` server error.

## 5. How it stays correct (optional reading)
*Not needed for the assignment: this explains what the infrastructure you're reusing does.*
1. **The chain is the source of truth; the database is a fast index.** Delete the database and the reconciler rebuilds it from the deploy block.
2. **Two ways in:** the *webhook* (push, seconds) and the *reconciler* (pull via `eth_getLogs`; fills gaps, confirms after `CONFIRMATIONS` blocks).
3. **Idempotent:** events are keyed `txHash:logIndex` and webhook deliveries by their id, so processing twice changes nothing (Alchemy retries).
4. **Reorg-safe, including derived status:** `Claim`/`Approval`/`Cancellation` rows point to their `ChainEvent` with `ON DELETE CASCADE`. An
   item's status is **not a stored column** — it's computed from which of those three rows exist (`cancelled` > `approved` > `claimed` > `open`).
   If a reorg removes the event behind a claim, the cascade deletes the `Claim` row and the item's status reverts to `open` automatically,
   with no extra code to "undo" a manually-set status field.
5. **Secure by default:** webhook HMAC on the raw body (constant-time compare), zod validation, helmet, CORS allow-list, rate limiting,
   env validated at startup, no private keys in backend or frontend.

## 6. Testing & CI
```bash
npm run test -w contracts   # 17 tests (every function + every custom error)
npm run test -w backend     # 11 tests against PostgreSQL: webhook signature, duplicates, out-of-order, backfill, reorg, validation
npm run test -w frontend    # error decoding
npm run typecheck           # all workspaces
```
Backend tests need PostgreSQL. With Docker (`npm run db:up`) they create their own test database automatically
(a fresh one whenever your migrations change). **With Neon:** create a separate database (e.g. `test`) in the
Neon dashboard and set `TEST_DATABASE_URL` to its URL first: bash `TEST_DATABASE_URL="postgresql://..." npm run test -w backend`,
PowerShell `$env:TEST_DATABASE_URL="postgresql://..."; npm run test -w backend`.

CI (`.github/workflows/ci.yml`) runs everything on every push with a PostgreSQL service.

## 7. Deploying online (bonus)
| Piece | Example (free tiers exist) | Notes |
|---|---|---|
| Database | Neon / Supabase | Run `npm run db:deploy -w backend` (applies migrations) on release |
| Backend | Render / Railway / Fly.io | Docker: run `docker build -f backend/Dockerfile -t dapp-backend .` **from this `dapp/` folder**; set env vars; health check `/ready`; run **one** instance |
| Frontend | Vercel / Netlify | `npm run build -w frontend`, set `VITE_API_URL`, add the frontend URL to `CORS_ORIGINS` |
| Webhook | Alchemy | Point it at `https://<your-backend>/webhooks/alchemy` |

## 8. Troubleshooting
| Problem | Fix |
|---|---|
| `No contract address yet` (backend or frontend) | Deploy, then `npm run export` (Sepolia) or `npm run export:local`; restart |
| `Invalid environment configuration` at backend start | The listed variable is missing/invalid in `backend/.env` |
| `HHE7: Configuration Variable "SEPOLIA_RPC_URL" not found` | `cd contracts` → `npx hardhat keystore set SEPOLIA_RPC_URL` (your Alchemy URL) |
| `keystore set` says the key already exists | The keystore is shared by all your Hardhat projects; it's already set. `--force` replaces it |
| Ignition error after changing the contract (module changed / reconciliation) | `npm run deploy:sepolia:reset`, then `export`, `db:reset`, new webhook |
| `P1001: Can't reach database server` / empty `DATABASE_URL` | Start Postgres (`npm run db:up`) or fix `DATABASE_URL` in `backend/.env` (Neon needs `?sslmode=require`) |
| `P2021: table does not exist` | `npm run db:migrate` |
| `/ready` → `rpc:false` | Wrong `RPC_URL` (Alchemy key? Sepolia enabled?), or `npm run chain` not running in local mode |
| Backend log stops at "backend started" for a while | The reconciler is catching up on history (10 blocks per request on Alchemy free). It logs "indexer up to date" when done |
| Webhook returns `401` / `403` | Signing key (`401`) or webhook id (`403`) in `.env` doesn't match that webhook |
| Webhook returns `400 unexpected payload` | Use the query from `npm run webhook:query` (it selects the fields the backend needs) |
| Items stay "pending confirmation" | They become final after `CONFIRMATIONS` blocks (~12 s each on Sepolia) |
| Frontend: "Cannot reach the backend" | Backend not running, wrong `VITE_API_URL`, or origin missing from `CORS_ORIGINS` |
| "Only the wallet that posted this item can do that" | You're trying to approve/cancel from a wallet other than the one that posted the item — switch MetaMask accounts |
| "You can't claim an item you posted yourself" | Switch to a different MetaMask account to test the claim flow |
| MetaMask "nonce too high" / stuck after restarting the local chain | MetaMask → Settings → Advanced → **Clear activity tab data** |
| `ENOSPC: System limit for number of file watchers reached` (Linux) | `echo fs.inotify.max_user_watches=524288 \| sudo tee -a /etc/sysctl.conf && sudo sysctl -p` |
| Windows: `&&` or `VAR=value` errors | You're in PowerShell 5: run commands one per line; use the PowerShell forms given above |

## 9. Viva prep

Be ready to explain, in your own words:
- **The state machine.** An item is `Open → Claimed → Approved`, or `Open → Cancelled`. Walk through `LostAndFound.sol`'s four functions
  and point at the `require`/`revert` that makes each transition legal only from the right state and only for the right caller
  (`postItem` anyone, `claimItem` anyone but the owner, `approveClaim`/`cancelAndRefund` owner only).
- **Why checks-effects-interactions.** In `approveClaim` and `cancelAndRefund`, the contract updates `status` and zeroes `bounty`
  *before* sending ETH with `.call`. If it sent the ETH first, a malicious finder/owner contract could re-enter and drain funds
  (the classic reentrancy bug) — ask "what would happen if I swapped those two lines?"
- **Why status isn't a stored database column.** `Item.status` doesn't exist in `schema.prisma` — it's derived in `dto.ts`'s
  `itemStatus()` from whether a `Claim`/`Approval`/`Cancellation` row exists. This means a blockchain reorg that deletes one of those
  rows (via `onDelete: Cascade`) automatically "un-happens" the status too, with zero extra code — see §5 above and the reorg test
  in `backend/test/indexing.test.ts`.
- **Push vs. pull indexing.** The Alchemy webhook gives near-instant updates; the reconciler's `eth_getLogs` polling is the fallback
  that guarantees nothing is ever missed, and is what finalizes/confirms events after `CONFIRMATIONS` blocks.
- **Why the frontend never reads the chain directly for display.** All reads go through the Express API/PostgreSQL (fast, consistent,
  queryable); only writes (post/claim/approve/cancel) go through MetaMask straight to the contract.
