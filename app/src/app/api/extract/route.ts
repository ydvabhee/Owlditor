/**
 * B3/B6 integration · POST /api/extract (owner: agent 002 calling 001's extractTerms · AC1).
 * Reads stored contract sourceText for the workspace, runs AI extraction, and persists draft terms.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ExtractResponse } from "@/lib/api-types";
import { AiConfigError, describeAi, getAiConfig } from "@/lib/ai/config";
import { AiCallError } from "@/lib/ai/complete";
import { getRepo } from "@/lib/db";
import { ExtractError, extractTerms } from "@/lib/extract";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const Body = z.object({ contractId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const raw = await req.json().catch(() => null);
    const parsed = Body.safeParse(raw);
    if (!parsed.success) {
      throw new RouteError(400, "bad_request", "contractId is required.");
    }

    const repo = await getRepo();
    const contract = await repo.getContract(workspaceId, parsed.data.contractId);
    if (!contract) {
      throw new RouteError(404, "not_found", "Contract not found in this workspace.");
    }

    let cfg;
    try {
      cfg = getAiConfig();
    } catch (e) {
      if (e instanceof AiConfigError) {
        throw new RouteError(500, "ai_not_configured", "The AI provider isn't set up.", e.message);
      }
      throw e;
    }

    let result;
    try {
      result = await extractTerms(cfg, { text: contract.sourceText });
    } catch (e) {
      if (e instanceof ExtractError) {
        throw new RouteError(422, "extraction_failed", e.message, e.fix);
      }
      if (e instanceof AiCallError) {
        throw new RouteError(502, "ai_error", e.message, "Check AI_PROVIDER / AI_MODEL / API key in app/.env.");
      }
      throw e;
    }

    await repo.updateContractExtraction(workspaceId, contract.id, {
      name: `${result.terms.contractId} · ${result.terms.customer.legalName}`,
      terms: result.terms,
      status: "extracted",
    });

    const body: ExtractResponse = {
      terms: result.terms,
      sourceText: contract.sourceText,
      unverified: result.unverified,
      meta: { parser: "text", pages: null, ai: describeAi(cfg), attempts: result.attempts, fileName: null },
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
