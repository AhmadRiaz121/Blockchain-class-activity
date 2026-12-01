// Server state via TanStack Query: caching, background refetch, polling while a claim is pending confirmation.
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { ItemStatus } from "../lib/types";

export const keys = {
  items: (status?: ItemStatus, owner?: string) => ["items", status ?? "all", owner ?? "all"] as const,
  item: (id: number) => ["item", id] as const,
  stats: ["stats"] as const,
};

export const useItems = (status?: ItemStatus, owner?: string) =>
  useQuery({ queryKey: keys.items(status, owner), queryFn: ({ signal }) => api.items(status, owner, 1, signal), refetchInterval: 15_000 });

export const useItem = (id: number) =>
  useQuery({
    queryKey: keys.item(id),
    queryFn: ({ signal }) => api.item(id, signal),
    // Poll faster while the item's own on-chain event may still be unconfirmed
    refetchInterval: (q) => (q.state.data && !q.state.data.postedConfirmed ? 5_000 : 15_000),
  });

export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: ({ signal }) => api.stats(signal), refetchInterval: 15_000 });
