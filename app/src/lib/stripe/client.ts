/**
 * B4 · Shared Stripe client factory (owner: agent 002 · KB §2, §7, AC6).
 * Pins Stripe API version and uses FetchHttpClient + SubtleCryptoProvider for Workers compatibility.
 */
import Stripe from "stripe";

export const STRIPE_API_VERSION = "2026-11-18.endive" as const;

export function createStripeClient(apiKey: string): Stripe {
  return new Stripe(apiKey, {
    apiVersion: STRIPE_API_VERSION,
    httpClient: Stripe.createFetchHttpClient(),
  });
}

export async function verifyWebhookEvent(rawBody: string, signature: string, secret: string): Promise<Stripe.Event> {
  const dummy = createStripeClient("sk_test_webhook_verifier");
  return dummy.webhooks.constructEventAsync(
    rawBody,
    signature,
    secret,
    undefined,
    Stripe.createSubtleCryptoProvider(),
  );
}
