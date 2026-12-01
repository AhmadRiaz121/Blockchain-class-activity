// Types of the backend API responses (keep in sync with backend/src/api).
export type ItemStatus = "open" | "claimed" | "approved" | "cancelled";

export interface Page<T> {
  page: number;
  pageSize: number;
  total: number;
  items: T[];
}

export interface ItemSummary {
  id: number;
  owner: string;
  description: string;
  bountyWei: string;
  deadline: string;
  postedAt: string;
  status: ItemStatus;
  finder: string | null;
}

export interface ItemDetail {
  id: number;
  owner: string;
  description: string;
  bountyWei: string;
  deadline: string;
  postedAt: string;
  status: ItemStatus;
  postedConfirmed: boolean;
  postedTx: string;
  claim: { finder: string; note: string; claimedAt: string } | null;
  approval: { finder: string; bountyWei: string; approvedAt: string } | null;
  cancellation: { refundWei: string; cancelledAt: string } | null;
}

export interface Stats {
  totalItems: number;
  open: number;
  claimed: number;
  approved: number;
  cancelled: number;
  totalBountyPaidWei: string;
  sync: { lastConfirmedBlock: number; chainHead: number | null; lagBlocks: number | null; webhookEnabled: boolean };
}
