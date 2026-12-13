/**
 * SHOULD S1 · GET /api/contracts/[id]/invoice (owner: agent 002 · A3 InvoiceViewResponse).
 */
import { NextResponse } from "next/server";
import { addDaysIso } from "@/lib/compile";
import { getRepo } from "@/lib/db";
import { computeExpectedInvoices } from "@/lib/expected";
import { SCENARIOS } from "@/lib/scenarios";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { citedFields } from "@/lib/terms";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const { id } = await ctx.params;
    const url = new URL(req.url);
    const scenarioId = url.searchParams.get("scenarioId") || "burn-through";
    const monthIndex = Math.max(0, Number(url.searchParams.get("monthIndex") ?? "3") || 0);

    const repo = await getRepo();
    const contract = await repo.getContract(workspaceId, id);
    if (!contract || !contract.terms) {
      throw new RouteError(404, "not_found", "Approved contract not found.");
    }

    const terms = contract.terms;
    const latestRun = await repo.getLatestRunForContract(workspaceId, id);
    const mismatch = latestRun?.runState.mismatches.find((m) => m.scenarioId === scenarioId && m.monthIndex === monthIndex);
    const cursor = latestRun?.runnerState.cursors.find((c) => c.scenarioId === scenarioId);
    const template = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    const expectedList = computeExpectedInvoices(terms, template.usage(terms), {
      includeFinalArrearsInvoice: template.checksFinalInvoice,
    });

    const invoice =
      cursor?.actualInvoices[monthIndex] ??
      mismatch?.actual ??
      expectedList[Math.min(monthIndex, expectedList.length - 1)];

    const dueDate =
      terms.paymentTerms.collectionMethod === "send_invoice" && terms.paymentTerms.daysUntilDue
        ? addDaysIso(invoice.invoiceDate, terms.paymentTerms.daysUntilDue)
        : null;

    const clauseQuotes: Record<string, string> = {};
    for (const f of citedFields(terms)) {
      clauseQuotes[f.cited.clause] = f.cited.quote;
    }

    return withWorkspaceCookie(
      NextResponse.json({
        vendorName: terms.vendorName,
        customerName: terms.customer.legalName,
        invoice,
        dueDate,
        clauseQuotes,
      }),
      workspaceId,
      isNew,
    );
  } catch (err) {
    return handleRouteError(err);
  }
}
