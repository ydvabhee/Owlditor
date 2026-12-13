/** B6 · GET /api/ai/status — which AI provider/model is configured (never returns keys). Owner: agent 001. */
import { NextResponse } from "next/server";
import { AiConfigError, describeAi, getAiConfig } from "@/lib/ai/config";

export async function GET() {
  try {
    return NextResponse.json({ ok: true, ai: describeAi(getAiConfig()), pdfParser: (process.env.PDF_PARSER ?? "local").trim() || "local" });
  } catch (e) {
    if (e instanceof AiConfigError) return NextResponse.json({ ok: false, error: e.message }, { status: 200 });
    throw e;
  }
}
