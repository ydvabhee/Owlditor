import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { toInvoiceFacts } from "@/lib/stripe/invoice-facts";

function stripeInvoice(extra: Record<string, unknown>): Stripe.Invoice {
  return {
    id: "in_1",
    status: "open",
    amount_due: 3000,
    currency: "usd",
    attempt_count: 1,
    ...extra,
  } as unknown as Stripe.Invoice;
}

describe("toInvoiceFacts (step 2)", () => {
  it("takes the decline code and message from the expanded payment intent", () => {
    const facts = toInvoiceFacts(
      stripeInvoice({
        payment_intent: { id: "pi_1", last_payment_error: { decline_code: "generic_decline", message: "Declined." } },
      }),
    );
    expect(facts).toEqual({
      id: "in_1",
      status: "open",
      amountDue: 3000,
      currency: "usd",
      attemptCount: 1,
      declineCode: "generic_decline",
      failureMessage: "Declined.",
    });
  });

  it("returns nulls when the payment intent is not expanded or has no error", () => {
    const facts = toInvoiceFacts(stripeInvoice({ payment_intent: "pi_1" }));
    expect(facts.declineCode).toBeNull();
    expect(facts.failureMessage).toBeNull();
  });

  it("defaults attempt count to zero when Stripe omits it", () => {
    expect(toInvoiceFacts(stripeInvoice({ attempt_count: undefined })).attemptCount).toBe(0);
  });
});
