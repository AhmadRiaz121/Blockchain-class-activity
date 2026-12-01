import type { ItemStatus } from "../lib/types";

export function StatusBadge({ status }: { status: ItemStatus }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}
