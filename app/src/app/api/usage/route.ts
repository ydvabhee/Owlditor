/**
 * Step 1 · POST /api/usage — a customer's app reports a batch of usage (PayKit operate loop).
 * body: { contractId, batchId, units } → one Stripe meter event in the connected account.
 * Idempotent: a batch that was already sent returns status "duplicate" and sends nothing.
 * A batch that failed earlier is retried with the same identifier, so Stripe deduplicates it.
 */
import { NextResponse } from "next/server";
import { getRepo } from "@/lib/db";
import type { UsageBatch } from "@/lib/db/repo";
import { getCustomerStripe } from "@/lib/stripe/customer";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";
import { buildUsageMeterEvent, UsageBody } from "@/lib/usage";

export type UsageResponse = {
  batchId: string;
  customerId: string;
  units: number;
  status: "sent" | "duplicate";
};

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = await req.json().catch(() => null);
    const parsed = UsageBody.safeParse(raw);
    if (!parsed.success) {
      throw new RouteError(400, "bad_request", parsed.error.issues[0]?.message ?? "Invalid usage batch.");
    }
    const { contractId, batchId, units } = parsed.data;

    const repo = await getRepo();
    const contract = await repo.getContract(workspaceId, contractId);
    if (!contract || !contract.compileMeta) {
      throw new RouteError(400, "contract_not_compiled", "Compile the contract to Stripe before reporting usage.");
    }
    const customerId = contract.compileMeta.customerId;
    const meterEventName = contract.compileMeta.meterEventName;
    if (!customerId) {
      throw new RouteError(
        400,
        "contract_needs_recompile",
        "This contract was compiled before usage reporting existed.",
        "Compile the contract again, then report usage.",
      );
    }

    const alreadySent = (batch: UsageBatch | null) => batch?.status === "sent";
    const response = (batch: UsageBatch, status: UsageResponse["status"]) =>
      withWorkspaceCookie(
        NextResponse.json<UsageResponse>({ batchId: batch.batchId, customerId: batch.customerId, units: batch.units, status }),
        workspaceId,
        isNew,
      );

    const existing = await repo.getUsageBatch(workspaceId, batchId);
    if (existing && (existing.units !== units || existing.contractId !== contractId)) {
      // Stripe keeps the first value it saw for an identifier, so a changed batch would be silently wrong.
      throw new RouteError(409, "batch_conflict", `Batch ${batchId} already exists with different units or contract.`, "Use a new batchId for a new batch.");
    }
    if (alreadySent(existing)) {
      return response(existing!, "duplicate");
    }

    const now = new Date().toISOString();
    const batch: UsageBatch = {
      workspaceId,
      batchId,
      contractId,
      customerId,
      units,
      status: "pending",
      error: null,
      createdAt: now,
      updatedAt: now,
    };
    if (!existing) {
      const inserted = await repo.insertUsageBatchIfNew(batch);
      if (!inserted) {
        // A concurrent request stored this batch first. Re-read it and stop if it was sent.
        const winner = await repo.getUsageBatch(workspaceId, batchId);
        if (alreadySent(winner)) return response(winner!, "duplicate");
      }
    }

    try {
      const { stripe } = await getCustomerStripe(workspaceId);
      await stripe.billing.meterEvents.create(
        buildUsageMeterEvent({ eventName: meterEventName, customerId, batchId, units }),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Stripe rejected the usage event.";
      await repo.updateUsageBatch(workspaceId, batchId, { status: "failed", error: message });
      throw err;
    }

    await repo.updateUsageBatch(workspaceId, batchId, { status: "sent", error: null });
    return response({ ...batch, status: "sent" }, "sent");
  } catch (err) {
    return handleRouteError(err);
  }
}
