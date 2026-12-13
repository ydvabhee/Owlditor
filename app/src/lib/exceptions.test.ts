import { describe, expect, it } from "vitest";
import { detectFailedRenewal, exceptionKey, type InvoiceFacts } from "@/lib/exceptions";

function invoice(overrides: Partial<InvoiceFacts> = {}): InvoiceFacts {
  return {
    id: "in_1",
    status: "open",
    amountDue: 3000,
    currency: "usd",
    attemptCount: 1,
    declineCode: "generic_decline",
    failureMessage: "Your card was declined.",
    ...overrides,
  };
}

describe("failed renewal detection (step 2)", () => {
  it("flags an open invoice that has failed at least one payment attempt", () => {
    const found = detectFailedRenewal(invoice());
    expect(found).toEqual({
      invoiceId: "in_1",
      amountDue: 3000,
      currency: "usd",
      attemptCount: 1,
      declineCode: "generic_decline",
      failureMessage: "Your card was declined.",
    });
  });

  it("flags an uncollectible invoice even with no recorded attempts", () => {
    expect(detectFailedRenewal(invoice({ status: "uncollectible", attemptCount: 0 }))).not.toBeNull();
  });

  it("does not flag an open invoice that has not been attempted yet", () => {
    expect(detectFailedRenewal(invoice({ attemptCount: 0 }))).toBeNull();
  });

  it("does not flag paid, void, or draft invoices", () => {
    expect(detectFailedRenewal(invoice({ status: "paid", attemptCount: 2 }))).toBeNull();
    expect(detectFailedRenewal(invoice({ status: "void", attemptCount: 2 }))).toBeNull();
    expect(detectFailedRenewal(invoice({ status: "draft", attemptCount: 0 }))).toBeNull();
  });

  it("does not flag an invoice with nothing owed", () => {
    expect(detectFailedRenewal(invoice({ amountDue: 0 }))).toBeNull();
  });

  it("keys exceptions by workspace and invoice", () => {
    expect(exceptionKey("ws_a", "in_1")).toBe("ws_a:in_1");
    expect(exceptionKey("ws_a", "in_1")).not.toBe(exceptionKey("ws_b", "in_1"));
  });
});
