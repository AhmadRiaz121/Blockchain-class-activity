// Shapes returned by the API (the frontend imports nothing from here - it has its own typed client).
export type ItemStatus = "open" | "claimed" | "approved" | "cancelled";

/** Status is DERIVED from which child row exists, never stored - see the comment on model Item in schema.prisma. */
export function itemStatus(it: { claim: unknown; approval: unknown; cancellation: unknown }): ItemStatus {
  if (it.cancellation) return "cancelled";
  if (it.approval) return "approved";
  if (it.claim) return "claimed";
  return "open";
}
