/**
 * B5 · GET /api/session (owner: agent 002 · A3 SessionResponse).
 * Ensures the anonymous signed workspace cookie exists and returns public connection + plan status.
 */
import { NextResponse } from "next/server";
import type { SessionResponse } from "@/lib/api-types";
import { getRepo, toPublicConnection } from "@/lib/db";
import { handleRouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET() {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const repo = await getRepo();
    const [conn, plan, contracts] = await Promise.all([
      repo.getConnection(workspaceId),
      repo.getPlan(workspaceId),
      repo.listContracts(workspaceId),
    ]);

    const body: SessionResponse = {
      workspaceId,
      connection: toPublicConnection(conn),
      plan: { status: plan.status, ...(plan.planName ? { planName: plan.planName } : {}) },
      latestContractId: contracts[0]?.id ?? null,
      contracts,
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
