/**
 * B6 (D10) · Provider-agnostic "give me JSON" call (owner: agent 001). Server-only. Plain fetch, no SDKs,
 * so it also runs on Cloudflare Workers later (D5).
 * - Anthropic: Messages API (optionally with a PDF document block).
 * - Everyone else: OpenAI-style POST {baseUrl}/chat/completions, with response_format json_object when supported.
 */
import type { AiConfig } from "@/lib/ai/config";

export type JsonRequest = {
  system: string;
  user: string;
  /** Optional PDF bytes — only sent when the provider is Anthropic (PDF_PARSER=ai). */
  pdfBase64?: string;
  maxTokens?: number;
};

export class AiCallError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

/** Anthropic API version header (as shown in Anthropic's PDF-support docs, checked 2026-12-12). */
const ANTHROPIC_VERSION = "2026-10-21";

export async function completeText(cfg: AiConfig, req: JsonRequest, fetchImpl: typeof fetch = fetch): Promise<string> {
  const maxTokens = req.maxTokens ?? 4000;
  if (cfg.protocol === "anthropic") {
    const content: unknown[] = [];
    if (req.pdfBase64) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: req.pdfBase64 } });
    content.push({ type: "text", text: req.user });
    const res = await fetchImpl(`${cfg.baseUrl}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": cfg.apiKey ?? "", "anthropic-version": ANTHROPIC_VERSION },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, system: req.system, messages: [{ role: "user", content }] }),
    });
    const data = await readJson(res, cfg);
    const text = (data?.content ?? []).filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("");
    if (!text) throw new AiCallError(`${cfg.label} returned no text.`);
    return text;
  }
  if (req.pdfBase64) throw new AiCallError(`${cfg.label} can't read PDFs directly here. Set PDF_PARSER=local.`);
  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: maxTokens,
    temperature: 0,
    messages: [
      { role: "system", content: req.system },
      { role: "user", content: req.user },
    ],
  };
  if (cfg.jsonObjectMode) body.response_format = { type: "json_object" };
  const res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await readJson(res, cfg);
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text) throw new AiCallError(`${cfg.label} returned no text.`);
  return text;
}

async function readJson(res: Response, cfg: AiConfig) {
  const raw = await res.text();
  let data: Record<string, any> | null = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { data = JSON.parse(raw); } catch { /* fall through */ }
  if (!res.ok) {
    const msg = data?.error?.message ?? data?.message ?? raw.slice(0, 300);
    const hint = res.status === 401 || res.status === 403 ? " Check the API key." : res.status === 404 ? " Check AI_MODEL and AI_BASE_URL." : res.status === 429 ? " Rate limited — wait a moment and retry." : "";
    throw new AiCallError(`${cfg.label} error ${res.status}: ${msg}.${hint}`, res.status);
  }
  return data;
}

/** Pulls the first JSON object out of a model reply (handles ```json fences and stray prose). */
export function parseJsonLoose(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model didn't return a JSON object.");
  return JSON.parse(candidate.slice(start, end + 1));
}
