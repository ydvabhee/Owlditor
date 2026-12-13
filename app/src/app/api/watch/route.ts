/**
 * Step 2 · POST /api/watch — scan the customer's invoices and open an exception for each failed renewal.
 * body: { contractId } → { scanned, failed, opened, hasMore, exceptions }
 * Idempotent: an invoice that already has an exception is not added again (`opened` counts only new rows).
 * Polling for the demo; a customer-account webhook can replace it later.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getRepo } from "@/lib/db";
import type { ExceptionRecord } from "@/lib/db/repo";
import { detectFailedRenewal } from "@/lib/exceptions";
import { getCustomerStripe } from "@/lib/stripe/customer";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { toInvoiceFacts } from "@/lib/stripe/invoice-facts";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const Body = z.object({ contractId: z.string().min(1) });

type WatchResponse = {
  scanned: number;
  failed: number;
  opened: number;
  hasMore: boolean;
  exceptions: ExceptionRecord[];
};

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new RouteError(400, "bad_request", "contractId is required.");
    }
    const { contractId } = parsed.data;

    const repo = await getRepo();
    const contract = await repo.getContract(workspaceId, contractId);
    if (!contract || !contract.compileMeta?.customerId) {
      throw new RouteError(
        400,
        "contract_needs_recompile",
        "Compile this contract before watching its renewals.",
        "Compile the contract again, then run the watch.",
      );
    }
    const customerId = contract.compileMeta.customerId;

    const { stripe } = await getCustomerStripe(workspaceId);
    const page = await stripe.invoices.list({
      customer: customerId,
      limit: 100,
      expand: ["data.payment_intent"],
    });

    const detectedAt = new Date().toISOString();
    let failed = 0;
    let opened = 0;
    for (const invoice of page.data) {
      const found = detectFailedRenewal(toInvoiceFacts(invoice));
      if (!found) continue;
      failed += 1;
      const inserted = await repo.insertExceptionIfNew({
        workspaceId,
        contractId,
        invoiceId: found.invoiceId,
        customerId,
        kind: "renewal_failed",
        status: "open",
        amountDue: found.amountDue,
        currency: found.currency,
        attemptCount: found.attemptCount,
        declineCode: found.declineCode,
        failureMessage: found.failureMessage,
        detectedAt,
      });
      if (inserted) opened += 1;
    }

    const body: WatchResponse = {
      scanned: page.data.length,
      failed,
      opened,
      hasMore: page.has_more,
      exceptions: await repo.listExceptions(workspaceId, contractId),
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
