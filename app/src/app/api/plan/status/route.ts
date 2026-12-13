/**
 * B9 · GET /api/plan/status (owner: agent 002 · A3 PlanStatus, AC5).
 */
import { NextResponse } from "next/server";
import type { PlanStatus } from "@/lib/api-types";
import { getRepo } from "@/lib/db";
import { handleRouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET() {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const repo = await getRepo();
    const plan = await repo.getPlan(workspaceId);
    const body: PlanStatus = {
      status: plan.status,
      ...(plan.planName ? { planName: plan.planName } : {}),
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
