/**
 * B7 · POST /api/compile (owner: agent 002 · A3 CompileResponse, AC2).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { CompileResponse } from "@/lib/api-types";
import { compileContractToStripe } from "@/lib/compile";
import { getRepo, toContractSummary } from "@/lib/db";
import { getCustomerStripe } from "@/lib/stripe/customer";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const Body = z.object({
  contractId: z.string().min(1),
  injectTypo: z.boolean().optional().default(false),
});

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
    if (!contract.terms || contract.status === "uploaded" || contract.status === "extracted") {
      throw new RouteError(400, "terms_not_approved", "Approve the contract terms before compiling to Stripe.");
    }

    const { stripe, connection } = await getCustomerStripe(workspaceId);
    const { objects, compileMeta } = await compileContractToStripe({
      stripe,
      connection,
      terms: contract.terms,
      injectTypo: parsed.data.injectTypo,
      existingMeta: contract.compileMeta,
    });

    const saved = await repo.saveCompiledContract(workspaceId, contract.id, {
      objects,
      compileMeta,
      typoInjected: parsed.data.injectTypo,
    });
    if (!saved) {
      throw new RouteError(404, "not_found", "Contract disappeared during compile.");
    }

    const body: CompileResponse = {
      contract: toContractSummary(saved),
      objects: saved.objects,
      typoInjected: saved.typoInjected,
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
