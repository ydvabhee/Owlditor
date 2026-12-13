/**
 * SHOULD S2 · POST /api/credit-notes (owner: agent 002 · KB §3.6, A3 CreditNoteResponse).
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

    const line = invoice.lines.data[parsed.data.lineIndex];
    if (!line) {
      throw new RouteError(400, "line_not_found", `Line ${parsed.data.lineIndex} does not exist on invoice ${invoice.id}.`);
    }

    const creditNote = await stripe.creditNotes.create({
      invoice: invoice.id,
      reason: "order_change",
      memo: parsed.data.reason,
      lines: [
        {
          type: "invoice_line_item",
          invoice_line_item: line.id,
          ...(line.amount > 0 ? { unit_amount: line.amount, quantity: 1 } : {}),
        },
      ],
    });

    const body: CreditNoteResponse = { creditNoteId: creditNote.id };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
