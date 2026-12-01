import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { short } from "../components/ConnectButton";
import { StatusBadge } from "../components/StatusBadge";
import { TxStatus } from "../components/TxStatus";
import { EXPLORER } from "../config";
import { useItem } from "../hooks/queries";
import { useTransaction } from "../hooks/useTransaction";
import { appContract } from "../lib/contract";
import { formatEth } from "../lib/format";
import { useWallet } from "../wallet/WalletProvider";

export function ItemPage() {
  const id = Number(useParams().id);
  const { account, chainOk, getSigner } = useWallet();
  const { data: it, isPending, error } = useItem(id);
  const tx = useTransaction();
  const [note, setNote] = useState("");

  if (isPending) return <p className="muted">Loading…</p>;
  if (error || !it) return <p className="error">{error?.message ?? "Not found"}</p>;

  const busy = tx.state.kind === "wallet" || tx.state.kind === "pending";
  const isOwner = !!account && account.toLowerCase() === it.owner.toLowerCase();
  const isPastDeadline = Date.now() >= new Date(it.deadline).getTime();

  const claim = (e: FormEvent) => {
    e.preventDefault();
    void tx.run(async () => appContract(await getSigner()).getFunction("claimItem")(id, note));
  };
  const approve = () => void tx.run(async () => appContract(await getSigner()).getFunction("approveClaim")(id));
  const cancel = () => void tx.run(async () => appContract(await getSigner()).getFunction("cancelAndRefund")(id));

  return (
    <section>
      <div className="row">
        <h1>Item #{it.id}</h1>
        <StatusBadge status={it.status} />
      </div>
      <p>{it.description}</p>
      <p className="muted">
        posted by {short(it.owner)} · bounty {formatEth(it.bountyWei)} ETH · deadline {new Date(it.deadline).toLocaleString()} · posted in{" "}
        <a href={`${EXPLORER}/tx/${it.postedTx}`} target="_blank" rel="noreferrer">
          {short(it.postedTx)}
        </a>{" "}
        {!it.postedConfirmed && <span className="muted">(pending confirmation)</span>}
      </p>

      <div className="card">
        <h2>Status</h2>

        {it.status === "open" && !isOwner && account && chainOk && (
          <form onSubmit={claim}>
            <label>
              Describe where/how you found it
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} required />
            </label>
            <button type="submit" disabled={busy}>
              Claim this item
            </button>
          </form>
        )}
        {it.status === "open" && isOwner && !isPastDeadline && (
          <p className="muted">Waiting for a finder to claim this item. You can cancel and get your bounty back after the deadline.</p>
        )}
        {it.status === "open" && isOwner && isPastDeadline && (
          <button className="warn" onClick={cancel} disabled={busy}>
            Cancel &amp; refund my {formatEth(it.bountyWei)} ETH bounty
          </button>
        )}
        {it.status === "open" && !account && <p className="muted">Connect your wallet to claim this item.</p>}

        {it.status === "claimed" && it.claim && (
          <>
            <p>
              Claimed by {short(it.claim.finder)}: “{it.claim.note}”
            </p>
            {isOwner && (
              <button onClick={approve} disabled={busy}>
                Approve &amp; pay {formatEth(it.bountyWei)} ETH to the finder
              </button>
            )}
            {!isOwner && <p className="muted">Waiting for the owner to approve this claim.</p>}
          </>
        )}

        {it.status === "approved" && it.approval && (
          <p className="ok">
            Approved — {formatEth(it.approval.bountyWei)} ETH paid to {short(it.approval.finder)} on {new Date(it.approval.approvedAt).toLocaleString()}.
          </p>
        )}

        {it.status === "cancelled" && it.cancellation && (
          <p className="muted">
            Cancelled by the owner — {formatEth(it.cancellation.refundWei)} ETH refunded on {new Date(it.cancellation.cancelledAt).toLocaleString()}.
          </p>
        )}

        <TxStatus state={tx.state} />
      </div>
    </section>
  );
}
