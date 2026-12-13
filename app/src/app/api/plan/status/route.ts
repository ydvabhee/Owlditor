/**
 * B9 · GET /api/plan/status (owner: agent 002 · A3 PlanStatus, AC5).
 * Reads plan state from DB; when pending on localhost without a webhook tunnel,
 * reconciles directly against the Stripe Checkout Session so Checkout return unlocks cleanly.
 */
import { NextResponse } from "next/server";
import type { PlanStatus } from "@/lib/api-types";
import { getRepo } from "@/lib/db";
import { handleRouteError } from "@/lib/stripe/errors";
import { getPlatformStripe } from "@/lib/stripe/platform";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET() {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const repo = await getRepo();
    let plan = await repo.getPlan(workspaceId);

    if (plan.status === "pending" && plan.checkoutSessionId && process.env.STRIPE_PLATFORM_SECRET_KEY) {
      try {
        const stripe = getPlatformStripe();
        const session = await stripe.checkout.sessions.retrieve(plan.checkoutSessionId);
        if (session.status === "complete" && (session.payment_status === "paid" || session.payment_status === "no_payment_required")) {
          const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
          const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
          plan = {
            ...plan,
            status: "active",
            planName: plan.planName ?? "Owlditor Growth",
            platformCustomerId: customerId ?? plan.platformCustomerId,
            platformSubscriptionId: subscriptionId ?? plan.platformSubscriptionId,
            updatedAt: new Date().toISOString(),
          };
          await repo.upsertPlan(plan);
        }
      } catch {
        // Keep current pending status if Stripe lookup fails transiently; webhook path still handles activation.
      }
    }

    const body: PlanStatus = {
      status: plan.status,
      ...(plan.planName ? { planName: plan.planName } : {}),
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
