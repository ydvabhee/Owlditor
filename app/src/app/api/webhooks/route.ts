/**
 * B9 · POST /api/webhooks (owner: agent 002 · KB §3.8, §7, AC5).
 * Verifies Stripe platform webhooks via constructEventAsync + SubtleCryptoProvider and flips plan status.
 */
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getRepo } from "@/lib/db";
import { verifyWebhookEvent } from "@/lib/stripe/client";
import { jsonError } from "@/lib/stripe/errors";

export async function POST(req: Request) {
  const secret = (process.env.STRIPE_PLATFORM_WEBHOOK_SECRET || "").trim();
  if (!secret || secret.endsWith("...")) {
    return jsonError(500, "webhook_not_configured", "STRIPE_PLATFORM_WEBHOOK_SECRET is not set.");
  }

  const sig = req.headers.get("stripe-signature");
  if (!sig) {
    return jsonError(400, "missing_signature", "Missing stripe-signature header.");
  }

  const rawBody = await req.text();
  let event: Stripe.Event;
  try {
    event = await verifyWebhookEvent(rawBody, sig, secret);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid webhook signature.";
    return jsonError(400, "invalid_signature", msg);
  }

  const repo = await getRepo();
  const isNew = await repo.recordWebhookEventIfNew(event.id, event.type);
  if (!isNew) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  const now = new Date().toISOString();

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null;
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? null;
    const wsId = session.metadata?.workspace_id;

    const existing =
      (wsId ? await repo.getPlan(wsId) : null) ??
      (await repo.findPlanByCheckoutSessionId(session.id)) ??
      (customerId ? await repo.findPlanByCustomerId(customerId) : null);

    if (existing) {
      await repo.upsertPlan({
        ...existing,
        status: "active",
        planName: "Owlditor Growth",
        platformCustomerId: customerId ?? existing.platformCustomerId,
        platformSubscriptionId: subscriptionId ?? existing.platformSubscriptionId,
        checkoutSessionId: session.id,
        updatedAt: now,
      });
    }
  } else if (event.type === "invoice.paid") {
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? null;
    if (customerId) {
      const existing = await repo.findPlanByCustomerId(customerId);
      if (existing) {
        await repo.upsertPlan({
          ...existing,
          status: "active",
          planName: existing.planName ?? "Owlditor Growth",
          updatedAt: now,
        });
      }
    }
  } else if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id ?? null;
    if (customerId) {
      const existing = await repo.findPlanByCustomerId(customerId);
      if (existing) {
        await repo.upsertPlan({ ...existing, status: "past_due", updatedAt: now });
      }
    }
  } else if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id ?? null;
    if (customerId) {
      const existing = await repo.findPlanByCustomerId(customerId);
      if (existing) {
        await repo.upsertPlan({ ...existing, status: "none", platformSubscriptionId: null, updatedAt: now });
      }
    }
  }

  return NextResponse.json({ received: true });
}
