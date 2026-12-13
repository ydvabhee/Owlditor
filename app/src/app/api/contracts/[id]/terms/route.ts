/**
 * B5/B6 bridge · PUT /api/contracts/[id]/terms (owner: agent 002 · A3 ApproveTermsResponse).
 */
import { NextResponse } from "next/server";
import type { ApproveTermsResponse } from "@/lib/api-types";
import { getRepo, toContractSummary } from "@/lib/db";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { Terms } from "@/lib/terms";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const { id } = await ctx.params;
    const raw = (await req.json().catch(() => null)) as { terms?: unknown } | null;
    const parsed = Terms.safeParse(raw?.terms);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new RouteError(
        400,
        "invalid_terms",
        issue ? `${issue.path.join(".") || "terms"}: ${issue.message}` : "Contract terms failed validation.",
      );
    }

    const repo = await getRepo();
    const updated = await repo.approveContractTerms(workspaceId, id, parsed.data);
    if (!updated) {
      throw new RouteError(404, "not_found", "Contract not found in this workspace.");
    }
    const body: ApproveTermsResponse = { contract: toContractSummary(updated) };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
