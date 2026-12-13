/**
 * SHOULD S2 · POST /api/credit-notes (owner: agent 002 · KB §3.6, A3 CreditNoteResponse).
 * Handles both `open` (send_invoice) and `paid` (charge_automatically) invoices via creditNotes.preview + credit_amount.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { CreditNoteResponse } from "@/lib/api-types";
import { getCustomerStripe } from "@/lib/stripe/customer";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const Body = z.object({
  stripeInvoiceId: z.string().min(1),
  lineIndex: z.number().int().min(0),
  reason: z.string().trim().min(1),
});

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = await req.json().catch(() => null);
    const parsed = Body.safeParse(raw);
    if (!parsed.success) {
      throw new RouteError(400, "bad_request", "stripeInvoiceId, lineIndex, and reason are required.");
    }

    const { stripe } = await getCustomerStripe(workspaceId);
    const invoice = await stripe.invoices.retrieve(parsed.data.stripeInvoiceId, { expand: ["lines"] });
    if (invoice.status !== "open" && invoice.status !== "paid") {
      throw new RouteError(
        409,
        "invoice_not_creditable",
        `Cannot issue a credit note while invoice status is "${invoice.status}".`,
        "Credit notes only apply to open or paid invoices.",
      );
    }

    // Match the non-zero invoice lines displayed in InvoiceBreakdown (skipping $0 flexible metered placeholders).
    const billableLines = invoice.lines.data.filter((l) => l.amount !== 0 || (l.quantity ?? 0) !== 0);
    const line = billableLines[parsed.data.lineIndex] ?? invoice.lines.data[parsed.data.lineIndex];
    if (!line) {
      throw new RouteError(
        400,
        "line_not_creditable",
        "That line represents an applied prepaid credit rather than a billable charge.",
        "Question a fee, prepay, or usage line item to issue a credit note.",
      );
    }

    const lineAmount = Math.max(0, line.amount);
    if (lineAmount === 0) {
      throw new RouteError(400, "zero_line", "This invoice line has a $0.00 amount and does not need a credit note.");
    }

    const existingCredits = await stripe.creditNotes.list({ invoice: invoice.id, limit: 20 });
    const alreadyCredited = existingCredits.data
      .filter((cn) => cn.status !== "void")
      .reduce((sum, cn) => sum + cn.total, 0);
    const remainingCreditable = Math.max(0, invoice.total - alreadyCredited);
    if (remainingCreditable <= 0) {
      throw new RouteError(
        409,
        "already_credited",
        "This invoice has already been credited in full.",
        "View the existing credit notes on this customer in Stripe.",
      );
    }

    const useLineItem = lineAmount <= remainingCreditable;
    const baseParams = useLineItem
      ? {
          invoice: invoice.id,
          reason: "order_change" as const,
          memo: parsed.data.reason,
          lines: [
            {
              type: "invoice_line_item" as const,
              invoice_line_item: line.id,
              unit_amount: lineAmount,
              quantity: 1,
            },
          ],
        }
      : {
          invoice: invoice.id,
          reason: "order_change" as const,
          memo: parsed.data.reason,
          lines: [
            {
              type: "custom_line_item" as const,
              description: line.description || "Disputed invoice line adjustment",
              unit_amount: remainingCreditable,
              quantity: 1,
            },
          ],
        };

    let creditAmountParam: { credit_amount?: number } = {};
    if (invoice.status === "paid") {
      const preview = await stripe.creditNotes.preview(baseParams);
      creditAmountParam = { credit_amount: preview.total };
    }

    const creditNote = await stripe.creditNotes.create({
      ...baseParams,
      ...creditAmountParam,
    });

    const body: CreditNoteResponse = {
      creditNoteId: creditNote.id,
      amountCents: creditNote.total,
      invoiceTotalCents: Math.max(0, remainingCreditable - creditNote.total),
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
