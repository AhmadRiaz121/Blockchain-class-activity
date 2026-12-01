import { Link } from "react-router";
import { StatusBadge } from "../components/StatusBadge";
import { useItems } from "../hooks/queries";
import { formatEth } from "../lib/format";
import { useWallet } from "../wallet/WalletProvider";

export function MyItemsPage() {
  const { account } = useWallet();
  const { data, isPending } = useItems(undefined, account);
  if (!account) return <p className="muted">Connect your wallet to see the items you've posted.</p>;
  if (isPending) return <p className="muted">Loading…</p>;
  return (
    <section>
      <h1>My posted items</h1>
      {data?.items.length === 0 && <p className="muted">You haven't posted any items yet.</p>}
      <ul className="list">
        {data?.items.map((it) => (
          <li key={it.id} className="card">
            <div className="row">
              <Link to={`/items/${it.id}`}>
                Item #{it.id} — {it.description}
              </Link>
              <StatusBadge status={it.status} />
            </div>
            <span className="muted">bounty {formatEth(it.bountyWei)} ETH</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
