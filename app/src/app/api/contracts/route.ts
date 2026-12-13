/**
 * B5/B6 bridge · POST /api/contracts (owner: agent 002 · A3 CreateContractResponse).
 * Accepts { source: "sample" }, { source: "text", text }, or multipart PDF (`file`) via local `pdfToText`.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ContractListResponse, CreateContractResponse } from "@/lib/api-types";
import { getRepo, toContractSummary } from "@/lib/db";
import { SAMPLE_CONTRACT_TEXT } from "@/lib/fixtures/sample-contract";
import { PdfError, pdfToText } from "@/lib/pdf";
import { handleRouteError, RouteError } from "@/lib/stripe/errors";
import { resolveWorkspace, withWorkspaceCookie } from "@/lib/workspace";

const JsonBody = z.discriminatedUnion("source", [
  z.object({ source: z.literal("sample") }),
  z.object({ source: z.literal("text"), text: z.string().trim().min(50, "Paste at least 50 characters of contract text.") }),
]);

export async function GET() {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const repo = await getRepo();
    const contracts = await repo.listContracts(workspaceId);
    const body: ContractListResponse = { contracts };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(req: Request) {
  try {
    const { workspaceId, isNew } = await resolveWorkspace();
    const contentType = req.headers.get("content-type") ?? "";

    let name = "Uploaded order form";
    let sourceText = "";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        throw new RouteError(400, "no_file", "No PDF file was uploaded.", "Choose a .pdf file and try again.");
      }
      name = file.name.replace(/\.pdf$/i, "") || "Uploaded order form";
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        const parsed = await pdfToText(bytes);
        sourceText = parsed.text;
      } catch (err) {
        if (err instanceof PdfError) {
          throw new RouteError(422, "pdf_unreadable", err.message, err.fix);
        }
        throw err;
      }
    } else {
      const raw = await req.json().catch(() => null);
      const parsed = JsonBody.safeParse(raw);
      if (!parsed.success) {
        throw new RouteError(
          400,
          "bad_request",
          parsed.error.issues[0]?.message || "Send { source: 'sample' }, { source: 'text', text }, or a PDF.",
        );
      }
      if (parsed.data.source === "sample") {
        name = "CL-2027-0142 · Northbeam Logistics Ltd";
        sourceText = SAMPLE_CONTRACT_TEXT;
      } else {
        name = "Pasted order form";
        sourceText = parsed.data.text;
      }
    }

    const repo = await getRepo();
    const id = `ctr_${globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const stored = await repo.createContract({
      id,
      workspaceId,
      name,
      sourceText,
      status: "uploaded",
    });

    const body: CreateContractResponse = {
      contract: toContractSummary(stored),
      sourceText: stored.sourceText,
    };
    return withWorkspaceCookie(NextResponse.json(body), workspaceId, isNew);
  } catch (err) {
    return handleRouteError(err);
  }
}
