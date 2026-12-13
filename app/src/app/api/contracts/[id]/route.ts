/**
 * B5/B6 bridge · GET /api/contracts/[id] (owner: agent 002 · A3 ContractDetailResponse).
 */
import { NextResponse } from "next/server";
import type { ContractDetailResponse } from "@/lib/api-types";
import { getRepo, toContractSummary } from "@/lib/db";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const { id } = await ctx.params;
    const repo = await getRepo();
    const contract = await repo.getContract(workspaceId, id);
    if (!contract) {
      throw new RouteError(404, "not_found", "That contract doesn't exist in this workspace.", "Upload or load the sample contract again.");
    }
    const latestRun = await repo.getLatestRunForContract(workspaceId, id);
    const body: ContractDetailResponse = {
      contract: toContractSummary(contract),
      sourceText: contract.sourceText,
      terms: contract.terms,
      objects: contract.objects,
      typoInjected: contract.typoInjected,
      latestRun: latestRun?.runState ?? null,
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
