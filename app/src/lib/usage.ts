/**
 * Usage ingest helpers (step 1 of the PayKit operate loop; pure, no I/O).
 * A usage batch becomes exactly one Stripe meter event. The identifier is derived from the
 * customer and the batch ID, so a retried batch can never be counted twice.
 */
import { z } from "zod";

export const USAGE_BATCH_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const USAGE_MAX_UNITS = 1_000_000;

export const UsageBody = z.object({
  contractId: z.string().min(1),
  batchId: z.string().regex(USAGE_BATCH_ID_PATTERN, "batchId: 1–64 letters, digits, '_' or '-'"),
  units: z.number().int().min(1).max(USAGE_MAX_UNITS),
});
export type UsageBodyInput = z.infer<typeof UsageBody>;

/** Storage key for a batch. Scoped to the workspace so two workspaces can reuse a batch ID. */
export function usageBatchKey(workspaceId: string, batchId: string): string {
  return `${workspaceId}:${batchId}`;
}

/** Meter event for one batch. Stripe's identifier is per meter event; it includes the customer so batches never collide across customers. */
export function buildUsageMeterEvent(args: {
  eventName: string;
  customerId: string;
  batchId: string;
  units: number;
}): { event_name: string; payload: { stripe_customer_id: string; value: string }; identifier: string } {
  return {
    event_name: args.eventName,
    payload: { stripe_customer_id: args.customerId, value: String(args.units) },
    identifier: `owlu_${args.customerId}_${args.batchId}`,
  };
}
