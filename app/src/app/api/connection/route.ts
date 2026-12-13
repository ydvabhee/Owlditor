/**
 * B5 · POST / DELETE /api/connection (owner: agent 002 · D6, M9, AC7).
 * Validates a Stripe restricted/secret key against Stripe, encrypts it at rest, and never returns it.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ConnectionStatus, DisconnectResponse } from "@/lib/api-types";
import { encryptSecret } from "@/lib/crypto";
import { getRepo, toPublicConnection } from "@/lib/db";
import { createStripeClient } from "@/lib/stripe/client";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const ConnectBody = z.object({
  key: z.string().trim().min(1),
});

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = await req.json().catch(() => null);
    const parsed = ConnectBody.safeParse(raw);
    if (!parsed.success) {
      throw new RouteError(400, "invalid_body", "Paste a Stripe restricted key to connect.");
    }

    const key = parsed.data.key;
    if (key.startsWith("pk_")) {
      throw new RouteError(
        400,
        "publishable_key",
        "That is a publishable key (pk_…), not a restricted key.",
        "Create a restricted key starting with rk_test_ in Developers → API keys.",
      );
    }
    if (!/^(rk|sk)_(test|live)_[A-Za-z0-9]{8,}$/.test(key)) {
      throw new RouteError(
        400,
        "invalid_key",
        "That doesn't look like a Stripe secret key.",
        "Sandbox keys start with rk_test_ (recommended) or sk_test_.",
      );
    }

    const stripe = createStripeClient(key);
    // Validate Account read + core billing/test-clock permissions upfront (M9, KB §8/§10).
    const account = await stripe.accounts.retrieve(null);
    await Promise.all([
      stripe.products.list({ limit: 1 }),
      stripe.billing.meters.list({ limit: 1 }),
      stripe.testHelpers.testClocks.list({ limit: 1 }),
    ]);

    const accountName =
      account.settings?.dashboard?.display_name?.trim() ||
      account.business_profile?.name?.trim() ||
      account.id;
    const mode: ConnectionStatus["mode"] = key.includes("_live_") ? "live" : "sandbox";
    const auth: ConnectionStatus["auth"] = key.startsWith("rk_") ? "restricted_key" : "restricted_key";
    const connectedAt = new Date().toISOString();
    const secretEnc = await encryptSecret(key);

    const repo = await getRepo();
    const stored = {
      workspaceId,
      accountId: account.id,
      accountName,
      mode,
      auth,
      secretEnc,
      keyLast4: key.slice(-4),
      connectedAt,
    };
    await repo.upsertConnection(stored);

    const status = toPublicConnection(stored)!;
    return withWorkspaceCookie(NextResponse.json(status), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function DELETE() {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const repo = await getRepo();
    await repo.deleteConnection(workspaceId);
    const body: DisconnectResponse = { ok: true };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
