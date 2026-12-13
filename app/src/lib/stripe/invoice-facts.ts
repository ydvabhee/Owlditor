/**
 * Maps a Stripe invoice to the facts the exception detector reads (step 2).
 * Kept out of the route file: Next.js route modules may export only HTTP handlers.
 */
import type Stripe from "stripe";
import type { InvoiceFacts } from "@/lib/exceptions";

/**
 * Reads the failed payment's decline code from the expanded payment intent.
 * VERIFY against the pinned Stripe API version before the demo: invoice payment fields moved in newer API versions.
 */
type ExpandedPayment = {
  payment_intent?: string | { last_payment_error?: { decline_code?: string; message?: string } | null } | null;
};

export function toInvoiceFacts(invoice: Stripe.Invoice): InvoiceFacts {
  const pi = (invoice as unknown as ExpandedPayment).payment_intent;
  const lastError = typeof pi === "object" && pi ? pi.last_payment_error ?? null : null;
  return {
    id: invoice.id ?? "",
    status: invoice.status ?? null,
    amountDue: invoice.amount_due,
    currency: invoice.currency,
    attemptCount: invoice.attempt_count ?? 0,
    declineCode: lastError?.decline_code ?? null,
    failureMessage: lastError?.message ?? null,
  };
}
