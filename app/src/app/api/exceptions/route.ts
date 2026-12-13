/**
 * Step 2 · GET /api/exceptions?contractId=… — the exception queue for one contract (newest first).
 * Reads only what /api/watch stored; it does not call Stripe.
 */
import { NextResponse } from "next/server";
import { getRepo } from "@/lib/db";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const contractId = new URL(req.url).searchParams.get("contractId")?.trim() ?? "";
    if (!contractId) {
      throw new RouteError(400, "bad_request", "contractId is required.");
    }
    const repo = await getRepo();
    const exceptions = await repo.listExceptions(workspaceId, contractId);
    return withWorkspaceCookie(NextResponse.json({ exceptions }), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
