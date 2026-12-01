import { parseEther } from "ethers";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { TxStatus } from "../components/TxStatus";
import { useTransaction } from "../hooks/useTransaction";
import { appContract } from "../lib/contract";
import { useWallet } from "../wallet/WalletProvider";

export function PostItemPage() {
  const { account, getSigner } = useWallet();
  const tx = useTransaction();
  const navigate = useNavigate();
  const [description, setDescription] = useState("");
  const [bounty, setBounty] = useState("0.01");
  const [hours, setHours] = useState(72);

  if (!account) return <p className="muted">Connect your wallet to post a lost item.</p>;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const deadline = Math.floor(Date.now() / 1000) + Math.round(hours * 3600);
    const ok = await tx.run(async () =>
      appContract(await getSigner()).getFunction("postItem")(description, deadline, { value: parseEther(bounty || "0") }),
    );
    if (ok) setTimeout(() => navigate("/"), 1500);
  }

  return (
    <section className="card narrow">
      <h1>Post a lost item</h1>
      <form onSubmit={(e) => void submit(e)}>
        <label>
          Description
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={300} required />
        </label>
        <label>
          Bounty (ETH)
          <input type="number" min={0.0001} step={0.0001} value={bounty} onChange={(e) => setBounty(e.target.value)} required />
        </label>
        <label>
          Cancel after how many hours if nobody claims it
          <input type="number" min={1} step={1} value={hours} onChange={(e) => setHours(Number(e.target.value))} />
        </label>
        <button type="submit" disabled={tx.state.kind === "wallet" || tx.state.kind === "pending"}>
          Post item (sends a transaction, locks the bounty)
        </button>
      </form>
      <TxStatus state={tx.state} />
    </section>
  );
}
