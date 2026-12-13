/**
 * B4 · Customer Stripe client loader (owner: agent 002 · D6, M9, AC7).
 * Decrypts the workspace's stored restricted key server-side only; never exposes it.
 */
import type Stripe from "stripe";
import { decryptSecret } from "@/lib/crypto";
import { getRepo, type StoredConnection } from "@/lib/db";
import { createStripeClient } from "@/lib/stripe/client";
import { RouteError } from "@/lib/stripe/errors";

export async function getCustomerStripe(workspaceId: string): Promise<{ stripe: Stripe; connection: StoredConnection }> {
  const repo = await getRepo();
  const connection = await repo.getConnection(workspaceId);
  if (!connection) {
    throw new RouteError(
      400,
      "stripe_not_connected",
      "No Stripe account is connected for this workspace.",
      "Paste a sandbox restricted key (rk_test_…) on the Upload screen first.",
    );
  }
  const secret = await decryptSecret(connection.secretEnc);
  return { stripe: createStripeClient(secret), connection };
}
