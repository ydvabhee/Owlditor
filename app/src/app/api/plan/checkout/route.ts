/**
 * B9 · POST /api/plan/checkout (owner: agent 002 · BUILD_PLAN §7, KB §1/§3.7/§10, AC5).
 * Creates a Stripe-hosted subscription Checkout Session for Owlditor Growth ($299/mo + $15/audit).
 */
import { NextResponse } from "next/server";
import type { CheckoutResponse } from "@/lib/api-types";
import { getRepo } from "@/lib/db";
import { handleRouteError } from "@/lib/stripe/errors";
import { getPlatformStripe } from "@/lib/stripe/platform";
import { ensurePlatformCatalog } from "@/lib/stripe/platform-catalog";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = (await req.json().catch(() => null)) as { contractId?: string } | null;
    const contractId = typeof raw?.contractId === "string" && raw.contractId ? raw.contractId : undefined;

    const repo = await getRepo();
    const existingPlan = await repo.getPlan(workspaceId);
    const stripe = getPlatformStripe();
    const catalog = await ensurePlatformCatalog(stripe);

    let platformCustomerId = existingPlan.platformCustomerId;
    if (!platformCustomerId) {
      const customer = await stripe.customers.create({
        metadata: { workspace_id: workspaceId },
      });
      platformCustomerId = customer.id;
    }

    const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
    const successUrl = contractId
      ? `${appUrl}/?c=${encodeURIComponent(contractId)}&checkout=success`
      : `${appUrl}/?checkout=success`;
    const cancelUrl = contractId ? `${appUrl}/?c=${encodeURIComponent(contractId)}` : `${appUrl}/`;

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: platformCustomerId,
      billing_address_collection: "required",
      customer_update: { name: "auto", address: "auto" },
      line_items: [
        { price: catalog.monthlyPriceId, quantity: 1 },
        { price: catalog.auditPriceId },
      ],
      subscription_data: {
        billing_mode: { type: "flexible" },
        metadata: { workspace_id: workspaceId },
      },
      metadata: {
        workspace_id: workspaceId,
        ...(contractId ? { contract_id: contractId } : {}),
      },
      success_url: successUrl,
      cancel_url: cancelUrl,
    });

    await repo.upsertPlan({
      workspaceId,
      status: existingPlan.status === "active" ? "active" : "pending",
      planName: "Owlditor Growth",
      platformCustomerId,
      platformSubscriptionId: existingPlan.platformSubscriptionId,
      checkoutSessionId: session.id,
      updatedAt: new Date().toISOString(),
    });

    const body: CheckoutResponse = { url: session.url! };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
