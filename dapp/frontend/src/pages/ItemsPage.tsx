import { useState } from "react";
import { Link } from "react-router";
import { StatusBadge } from "../components/StatusBadge";
import { useItems } from "../hooks/queries";
import type { ItemStatus } from "../lib/types";
import { formatEth } from "../lib/format";

const FILTERS: (ItemStatus | undefined)[] = [undefined, "open", "claimed", "approved", "cancelled"];

export function ItemsPage() {
  const [status, setStatus] = useState<ItemStatus>();
  const { data, isPending, error } = useItems(status);

  return (
    <section>
      <div className="row">
        <h1>Lost &amp; Found</h1>
        <div className="filters">
          {FILTERS.map((f) => (
            <button key={f ?? "all"} className={f === status ? "chip active" : "chip"} onClick={() => setStatus(f)}>
              {f ?? "all"}
            </button>
          ))}
        </div>
      </div>
      {isPending && <p className="muted">Loading…</p>}
      {error && <p className="error">{error.message}</p>}
      {data?.items.length === 0 && <p className="muted">No items posted yet.</p>}
      <div className="cards">
        {data?.items.map((it) => (
          <Link key={it.id} to={`/items/${it.id}`} className="card item-card">
            <div className="row">
              <h3>Item #{it.id}</h3>
              <StatusBadge status={it.status} />
            </div>
            <p>{it.description}</p>
            <p className="muted">
              bounty {formatEth(it.bountyWei)} ETH · deadline {new Date(it.deadline).toLocaleString()}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
