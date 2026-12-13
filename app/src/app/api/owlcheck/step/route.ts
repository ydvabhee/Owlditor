/**
 * B8 · POST /api/owlcheck/step (owner: agent 002 · A3 StepRunRequest → RunState, AC3, M6).
 * Advances/polls clocks one tick (<10s), and sends `owlditor_contract_audits` on run completion.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getRepo } from "@/lib/db";
import { stepOwlCheckRun } from "@/lib/runner";
import { getCustomerStripe } from "@/lib/stripe/customer";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { getPlatformStripe } from "@/lib/stripe/platform";
import { AUDIT_METER_EVENT_NAME } from "@/lib/stripe/platform-catalog";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const Body = z.object({ runId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = await req.json().catch(() => null);
    const parsed = Body.safeParse(raw);
    if (!parsed.success) {
      throw new RouteError(400, "bad_request", "runId is required.");
    }

    const repo = await getRepo();
    const run = await repo.getRun(workspaceId, parsed.data.runId);
    if (!run) {
      throw new RouteError(404, "not_found", "Owl Check run not found in this workspace.");
    }

    const contract = await repo.getContract(workspaceId, run.contractId);
    if (!contract || !contract.terms || !contract.compileMeta) {
      throw new RouteError(400, "contract_not_compiled", "Contract compilation metadata is missing.");
    }

    const { stripe } = await getCustomerStripe(workspaceId);
    const updated = await stepOwlCheckRun({
      stripe,
      run,
      terms: contract.terms,
      compileMeta: contract.compileMeta,
    });

    // When a run finishes, report 1 contract audit to Owlditor's own platform meter (M6).
    if (updated.status !== "running" && !updated.runnerState.auditMeterReported) {
      const plan = await repo.getPlan(workspaceId);
      if (plan.platformCustomerId) {
        try {
          const platformStripe = getPlatformStripe();
          await platformStripe.billing.meterEvents.create({
            event_name: AUDIT_METER_EVENT_NAME,
            payload: { stripe_customer_id: plan.platformCustomerId, value: "1" },
            identifier: `audit_${updated.runId}`,
          });
          updated.runnerState.auditMeterReported = true;
        } catch (meterErr) {
          console.warn("Platform audit meter event skipped:", meterErr);
        }
      }
    }

    await repo.updateRun(updated);
    if (updated.status === "passed" && contract.status === "compiled") {
      await repo.updateContractStatus(workspaceId, contract.id, "checked");
    }

    return withWorkspaceCookie(NextResponse.json(updated.runState), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
