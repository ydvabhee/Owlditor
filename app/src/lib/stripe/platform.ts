/**
 * B4 · Owlditor platform Stripe client (owner: agent 002 · KB §8).
 * Used ONLY for charging Owlditor's own plan (Checkout, owlditor_contract_audits meter, platform webhooks).
 */
import type Stripe from "stripe";
import { createStripeClient } from "@/lib/stripe/client";
import { RouteError } from "@/lib/stripe/errors";

let cachedPlatformClient: Stripe | null = null;
let cachedPlatformKey: string | null = null;

export function getPlatformStripe(): Stripe {
  const key = (process.env.STRIPE_PLATFORM_SECRET_KEY || "").trim();
  if (!key || key.endsWith("...")) {
    throw new RouteError(
      500,
      "platform_not_configured",
      "Owlditor platform Stripe key is not configured.",
      "Set STRIPE_PLATFORM_SECRET_KEY in app/.env.",
    );
  }
  if (!cachedPlatformClient || cachedPlatformKey !== key) {
    cachedPlatformKey = key;
    cachedPlatformClient = createStripeClient(key);
  }
  return cachedPlatformClient;
}
