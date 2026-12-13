/**
 * Exception queue (step 2 of the PayKit operate loop): pure detection, no I/O.
 * A renewal invoice becomes an exception when the customer still owes money and the
 * payment has failed. Detection reads only Stripe's invoice fields, never contract text.
 */

/** The Stripe invoice fields the detector reads. Filled in by the watch route from the Stripe API. */
export type InvoiceFacts = {
  id: string;
  status: string | null; // open | paid | uncollectible | void | draft
  amountDue: number; // minor units, e.g. cents
  currency: string;
  attemptCount: number;
  declineCode: string | null;
  failureMessage: string | null;
};

export type FailedRenewal = {
  invoiceId: string;
  amountDue: number;
  currency: string;
  attemptCount: number;
  declineCode: string | null;
  failureMessage: string | null;
};

/**
 * A failed renewal is an unpaid invoice (amount due > 0) that Stripe has tried to collect and
 * could not: either the invoice is uncollectible, or it is still open after at least one failed attempt.
 * Paid, void, draft and zero-amount invoices are never exceptions.
 */
export function detectFailedRenewal(invoice: InvoiceFacts): FailedRenewal | null {
  if (invoice.amountDue <= 0) return null;
  const failed =
    invoice.status === "uncollectible" || (invoice.status === "open" && invoice.attemptCount > 0);
  if (!failed) return null;
  return {
    invoiceId: invoice.id,
    amountDue: invoice.amountDue,
    currency: invoice.currency,
    attemptCount: invoice.attemptCount,
    declineCode: invoice.declineCode,
    failureMessage: invoice.failureMessage,
  };
}

/** Storage key for an exception. Scoped to the workspace so one invoice ID never collides across workspaces. */
export function exceptionKey(workspaceId: string, invoiceId: string): string {
  return `${workspaceId}:${invoiceId}`;
}
