/**
 * B9 · POST /api/activate (owner: agent 002 · M7, A3 ActivateResponse).
 * Gate: refuses with 409 unless the latest Owl Check run passed AND Owlditor's plan is active.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ActivateResponse } from "@/lib/api-types";
import { getRepo, toContractSummary } from "@/lib/db";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const Body = z.object({ contractId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = await req.json().catch(() => null);
    const parsed = Body.safeParse(raw);
    if (!parsed.success) {
      throw new RouteError(400, "bad_request", "contractId is required.");
    }

    const repo = await getRepo();
    const contract = await repo.getContract(workspaceId, parsed.data.contractId);
    if (!contract) {
      throw new RouteError(404, "not_found", "Contract not found in this workspace.");
    }
    if (!contract.terms) {
      throw new RouteError(409, "terms_not_approved", "Approve the contract terms and pass Owl Check before activating.");
    }

    const [latestRun, plan] = await Promise.all([
      repo.getLatestRunForContract(workspaceId, contract.id),
      repo.getPlan(workspaceId),
    ]);

    if (!latestRun || latestRun.status !== "passed") {
      throw new RouteError(
        409,
        "owlcheck_not_passed",
        "Owl Check hasn't passed all scenarios yet.",
        "Run the Owl Check and fix any mismatches before activating billing.",
      );
    }

    if (contract.compileMeta?.compiledAt && latestRun.runnerState.compiledAt !== contract.compileMeta.compiledAt) {
      throw new RouteError(
        409,
        "owlcheck_stale",
        "The billing objects were re-compiled after the last Owl Check.",
        "Run the Owl Check again on the latest compiled Stripe setup before going live.",
      );
    }

    if (plan.status !== "active") {
      throw new RouteError(
        409,
        "plan_not_active",
        "Your Owlditor plan is not active yet.",
        "Start the Owlditor Growth plan via Checkout first.",
      );
    }

    const firstInvoiceDate = contract.terms.term.startDate;
    const updated = await repo.updateContractStatus(workspaceId, contract.id, "live", firstInvoiceDate);
    if (!updated) {
      throw new RouteError(404, "not_found", "Contract disappeared during activation.");
    }

    const body: ActivateResponse = {
      contract: toContractSummary(updated),
      firstInvoiceDate,
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
