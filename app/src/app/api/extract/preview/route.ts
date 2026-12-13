/**
 * B6 · POST /api/extract/preview — stateless extraction for testing and for the UI before B3 storage exists.
 * Body: multipart `file` (PDF) | JSON { source: "sample" } | JSON { source: "text", text }.
 * Returns ExtractResponse + `meta` (which parser/AI was used). Owner: agent 001.
 */
import { NextResponse } from "next/server";
import type { ApiError, ExtractResponse, ExtractMeta } from "@/lib/api-types";
import { AiConfigError, describeAi, getAiConfig } from "@/lib/ai/config";
import { AiCallError } from "@/lib/ai/complete";
import { ExtractError, extractTerms } from "@/lib/extract";
import { PdfError, pdfToText } from "@/lib/pdf";
import { SAMPLE_CONTRACT_TEXT } from "@/lib/fixtures/sample-contract";

export type ExtractPreviewResponse = ExtractResponse & { meta: ExtractMeta };

const fail = (status: number, code: string, message: string, fix?: string) =>
  NextResponse.json<ApiError>({ error: { code, message, fix } }, { status });

export async function POST(req: Request) {
  let cfg;
  try {
    cfg = getAiConfig();
  } catch (e) {
    if (e instanceof AiConfigError) return fail(500, "ai_not_configured", "The AI provider isn't set up.", e.message);
    throw e;
  }

  try {
    let text: string | null = null;
    let pdfBase64: string | null = null;
    let parser: "local" | "ai" | "text" = "text";
    let pages: number | null = null;
    let fileName: string | null = null;

    const type = req.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return fail(400, "no_file", "No file was uploaded.", "Choose a PDF and try again.");
      fileName = file.name;
      const bytes = new Uint8Array(await file.arrayBuffer());
      const wantAi = (process.env.PDF_PARSER ?? "local").trim().toLowerCase() === "ai";
      if (wantAi && cfg.protocol === "anthropic") {
        parser = "ai";
        pdfBase64 = Buffer.from(bytes).toString("base64");
      } else {
        const out = await pdfToText(bytes);
        text = out.text;
        pages = out.pages;
        parser = "local";
      }
    } else {
      const body = (await req.json().catch(() => null)) as { source?: string; text?: string } | null;
      if (body?.source === "sample") text = SAMPLE_CONTRACT_TEXT;
      else if (body?.source === "text" && typeof body.text === "string" && body.text.trim().length >= 50) text = body.text;
      else return fail(400, "bad_request", "Send a PDF, the sample, or at least 50 characters of contract text.");
    }

    const result = await extractTerms(cfg, pdfBase64 ? { pdfBase64 } : { text: text! });
    return NextResponse.json<ExtractPreviewResponse>({
      terms: result.terms,
      sourceText: result.sourceText,
      unverified: result.unverified,
      meta: { parser, pages, ai: describeAi(cfg), attempts: result.attempts, fileName },
    });
  } catch (e) {
    if (e instanceof PdfError) return fail(422, "pdf_unreadable", e.message, e.fix);
    if (e instanceof ExtractError) return fail(422, "extraction_failed", e.message, e.fix);
    if (e instanceof AiCallError) return fail(502, "ai_error", e.message, "Check AI_PROVIDER / AI_MODEL / the API key in app/.env.");
    console.error("extract/preview failed", e);
    return fail(500, "internal", "Extraction failed unexpectedly.", "See the server log.");
  }
}
