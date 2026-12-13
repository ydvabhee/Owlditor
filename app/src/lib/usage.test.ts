import { describe, expect, it } from "vitest";
import { buildUsageMeterEvent, UsageBody, usageBatchKey } from "@/lib/usage";

describe("usage ingest helpers (step 1)", () => {
  it("builds one meter event per batch with the batch-derived identifier", () => {
    const event = buildUsageMeterEvent({
      eventName: "owlditor_api_calls_ab12",
      customerId: "cus_123",
      batchId: "batch-001",
      units: 1200,
    });
    expect(event).toEqual({
      event_name: "owlditor_api_calls_ab12",
      payload: { stripe_customer_id: "cus_123", value: "1200" },
      identifier: "owlu_cus_123_batch-001",
    });
  });

  it("gives the same identifier for a retried batch, so Stripe can dedupe it", () => {
    const first = buildUsageMeterEvent({ eventName: "e", customerId: "cus_1", batchId: "b1", units: 5 });
    const retry = buildUsageMeterEvent({ eventName: "e", customerId: "cus_1", batchId: "b1", units: 5 });
    expect(retry.identifier).toBe(first.identifier);
  });

  it("scopes batch keys to the workspace", () => {
    expect(usageBatchKey("ws_a", "b1")).not.toBe(usageBatchKey("ws_b", "b1"));
  });

  it("accepts a valid body and rejects bad batch IDs, zero, fractions and oversize units", () => {
    const ok = UsageBody.safeParse({ contractId: "OF-1", batchId: "b_1-2", units: 800 });
    expect(ok.success).toBe(true);

    expect(UsageBody.safeParse({ contractId: "OF-1", batchId: "has space", units: 1 }).success).toBe(false);
    expect(UsageBody.safeParse({ contractId: "OF-1", batchId: "", units: 1 }).success).toBe(false);
    expect(UsageBody.safeParse({ contractId: "OF-1", batchId: "b", units: 0 }).success).toBe(false);
    expect(UsageBody.safeParse({ contractId: "OF-1", batchId: "b", units: 1.5 }).success).toBe(false);
    expect(UsageBody.safeParse({ contractId: "OF-1", batchId: "b", units: 1_000_001 }).success).toBe(false);
  });
});
