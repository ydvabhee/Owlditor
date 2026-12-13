/**
 * B8 · POST /api/owlcheck/start (owner: agent 002 · A3 StartRunRequest → RunState, AC3).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getRepo } from "@/lib/db";
import { startOwlCheckRun } from "@/lib/runner";
import { getCustomerStripe } from "@/lib/stripe/customer";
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
    if (!contract || !contract.terms || !contract.compileMeta) {
      throw new RouteError(
        400,
        "contract_not_compiled",
        "Compile the contract to Stripe before running Owl Check.",
      );
    }

    const previousRun = await repo.getLatestRunForContract(workspaceId, contract.id);
    const previousClockIds = previousRun?.runnerState.cursors.map((c) => c.clockId) ?? [];

    const { stripe } = await getCustomerStripe(workspaceId);
    const storedRun = await startOwlCheckRun({
      stripe,
      workspaceId,
      contractId: contract.id,
      terms: contract.terms,
      compileMeta: contract.compileMeta,
      previousClockIds,
    });
    await repo.createRun(storedRun);

    return withWorkspaceCookie(NextResponse.json(storedRun.runState), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
