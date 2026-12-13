/**
 * B6 · Contract text → Terms (owner: agent 001, reassigned D10). Server-only.
 * The AI only READS: it returns terms + verbatim quotes. We validate with the zod schema (lib/terms.ts),
 * retry once with the validation errors, then check every quote appears in the source text (AC1).
 * It never computes money (AC4) and never touches Stripe.
 */
import { Terms, unverifiedQuotes } from "@/lib/terms";
import type { AiConfig } from "@/lib/ai/config";
import { completeText, parseJsonLoose, type JsonRequest } from "@/lib/ai/complete";

export type Completer = (cfg: AiConfig, req: JsonRequest) => Promise<string>;

export type ExtractResult = { terms: Terms; sourceText: string; unverified: string[]; attempts: number };

export class ExtractError extends Error {
  constructor(message: string, public fix?: string) {
    super(message);
  }
}

const SHAPE = `{
  "contractId": string (order form number, else a short id),
  "vendorName": string,
  "customer": { "legalName": string, "country": ISO-3166 alpha-2 like "GB", "address": string, "clause": string, "quote": string, "confidence": number },
  "currency": { "value": 3-letter lowercase like "usd", "clause", "quote", "confidence" },
  "term": { "startDate": "YYYY-MM-DD", "months": integer, "endBehavior": "cancel" | "release", "clause", "quote", "confidence" },
  "ramp": [ { "fromMonth": integer, "toMonth": integer, "monthlyFee": number, "clause", "quote", "confidence" } ],
  "feeTiming": { "value": "advance", "anchorDay": integer 1-28, "clause", "quote", "confidence" },
  "prepaidCommit": null | { "amount": number, "invoicedOn": "YYYY-MM-DD", "appliesTo": "usage", "expires": "end_of_term", "clause", "quote", "confidence" },
  "overage": { "unit": snake_case like "api_call", "unitSize": integer, "pricePerUnitSize": number, "timing": "arrears", "clause", "quote", "confidence" },
  "paymentTerms": { "collectionMethod": "send_invoice" | "charge_automatically", "daysUntilDue": integer | null, "clause", "quote", "confidence" }
}`;

const SYSTEM = `You extract the commercial terms of a signed SaaS order form for a billing system.
Return ONLY one JSON object with exactly this shape (no prose, no markdown):
${SHAPE}
Rules:
- "quote" must be copied character-for-character from the contract: the sentence that states the term, WITHOUT the clause number in front. Never paraphrase, never join sentences from different clauses.
- "clause" is the clause number as written, e.g. "4.2".
- Money is a plain number in major units (USD 2,000 → 2000; USD 2.00 per 1,000 calls → pricePerUnitSize 2, unitSize 1000).
- "ramp" lists every platform-fee step in order and must cover months 1..term.months with no gaps. A flat fee is one step.
- "prepaidCommit" is null when the contract has no prepaid commitment.
- "confidence" is 0..1: how sure you are that the value is right. Use < 0.8 when the contract is ambiguous.
- If a field isn't in the contract, make the most reasonable choice and give it confidence 0.3.`;

const NUMERIC_KEYS = new Set(["monthlyFee", "amount", "pricePerUnitSize", "unitSize", "months", "fromMonth", "toMonth", "anchorDay", "daysUntilDue", "confidence"]);

/** Turns "2,000" / "$2.00" strings into numbers for known numeric fields; models sometimes quote numbers. */
export function coerceNumbers(v: unknown, key = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => coerceNumbers(x));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, coerceNumbers(x, k)]));
  if (NUMERIC_KEYS.has(key) && typeof v === "string") {
    const n = Number(v.replace(/[$,\s]|usd/gi, ""));
    return Number.isFinite(n) ? n : v;
  }
  return v;
}

function issuesText(err: { issues: { path: PropertyKey[]; message: string }[] }) {
  return err.issues.slice(0, 12).map((i) => `- ${i.path.map(String).join(".") || "(root)"}: ${i.message}`).join("\n");
}

/**
 * Extracts Terms from contract text (or, for Anthropic with PDF_PARSER=ai, from the PDF itself).
 * `complete` is injectable for tests.
 */
export async function extractTerms(
  cfg: AiConfig,
  input: { text: string } | { pdfBase64: string },
  complete: Completer = completeText,
): Promise<ExtractResult> {
  const fromPdf = "pdfBase64" in input;
  const baseUser = fromPdf
    ? `The contract is the attached PDF. Return {"sourceText": <the full contract text transcribed exactly>, "terms": <the object described>}.`
    : `CONTRACT:\n"""\n${input.text}\n"""\nReturn the JSON object now.`;

  let user = baseUser;
  let lastErr = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const reply = await complete(cfg, { system: SYSTEM, user, pdfBase64: fromPdf ? input.pdfBase64 : undefined, maxTokens: 8000 });
    let parsed: unknown;
    try {
      parsed = parseJsonLoose(reply);
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "Invalid JSON";
      user = `${baseUser}\n\nYour previous reply wasn't valid JSON (${lastErr}). Reply with the JSON object only.`;
      continue;
    }
    let sourceText = fromPdf ? "" : input.text;
    if (fromPdf) {
      const obj = parsed as { sourceText?: unknown; terms?: unknown };
      sourceText = typeof obj.sourceText === "string" ? obj.sourceText : "";
      parsed = obj.terms;
    }
    const result = Terms.safeParse(coerceNumbers(parsed));
    if (result.success) {
      return { terms: result.data, sourceText, unverified: unverifiedQuotes(result.data, sourceText), attempts: attempt };
    }
    lastErr = issuesText(result.error);
    user = `${baseUser}\n\nYour previous JSON had these problems — fix them and reply with the corrected JSON object only:\n${lastErr}`;
  }
  throw new ExtractError("The AI couldn't produce valid terms for this contract.", `Details: ${lastErr.slice(0, 400)}`);
}
