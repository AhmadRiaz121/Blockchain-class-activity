// Typed client for the Express backend. The frontend never reads the chain for data - the backend is the read layer.
import { API_URL } from "../config";
import type { ItemDetail, ItemStatus, ItemSummary, Page, Stats } from "./types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { signal, headers: { accept: "application/json" } });
  } catch {
    throw new ApiError(0, "Cannot reach the backend. Is it running?");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  items: (status?: ItemStatus, owner?: string, page = 1, signal?: AbortSignal) =>
    get<Page<ItemSummary>>(`/api/items?page=${page}${status ? `&status=${status}` : ""}${owner ? `&owner=${owner}` : ""}`, signal),
  item: (id: number, signal?: AbortSignal) => get<ItemDetail>(`/api/items/${id}`, signal),
  stats: (signal?: AbortSignal) => get<Stats>("/api/stats", signal),
};
