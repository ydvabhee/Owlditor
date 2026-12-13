import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getAiConfig, AiConfigError } from "@/lib/ai/config";
import { parseJsonLoose } from "@/lib/ai/complete";
import { extractTerms, coerceNumbers, type Completer } from "@/lib/extract";
import { pdfToText, PdfError } from "@/lib/pdf";
import { unverifiedQuotes } from "@/lib/terms";
import { SAMPLE_TERMS } from "@/lib/fixtures/sample-terms";
import { SAMPLE_CONTRACT_TEXT } from "@/lib/fixtures/sample-contract";

describe("AI provider flag (D10)", () => {
  it("Abhishek's .env: OPENAI_API_KEY + OPENAI_API_BASE_URL=Groq → Groq preset", () => {
    const c = getAiConfig({ OPENAI_API_KEY: "gsk_test123", OPENAI_API_BASE_URL: "https://api.groq.com/openai/v1/" });
    expect(c.provider).toBe("groq");
    expect(c.baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(c.model).toBe("openai/gpt-oss-120b");
    expect(c.jsonObjectMode).toBe(true);
    expect(c.apiKey).toBe("gsk_test123");
  });
  it("explicit provider + model win", () => {
    const c = getAiConfig({ AI_PROVIDER: "gemini", AI_MODEL: "gemini-x", GEMINI_API_KEY: "k" });
    expect([c.provider, c.model, c.baseUrl]).toEqual(["gemini", "gemini-x", "https://generativelanguage.googleapis.com/v1beta/openai"]);
  });
  it("any OpenAI-compatible URL needs a model, key optional", () => {
    expect(() => getAiConfig({ AI_PROVIDER: "openai_compatible", AI_BASE_URL: "http://localhost:11434/v1" })).toThrow(AiConfigError);
    expect(getAiConfig({ AI_BASE_URL: "http://localhost:11434/v1", AI_MODEL: "llama3" }).provider).toBe("openai_compatible");
  });
  it("placeholder keys from .env.example count as missing", () => {
    expect(() => getAiConfig({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-ant-..." })).toThrow(/ANTHROPIC_API_KEY/);
  });
});

describe("local PDF parser (D9)", () => {
  it("reads the sample PDF and keeps every clause quote findable", async () => {
    const bytes = new Uint8Array(await readFile(path.join(__dirname, "../../test-fixtures/sample-contract.pdf")));
    const { text, pages } = await pdfToText(bytes);
    expect(pages).toBe(1);
    expect(unverifiedQuotes(SAMPLE_TERMS, text)).toEqual([]);
  });
  it("rejects non-PDF bytes", async () => {
    await expect(pdfToText(new TextEncoder().encode("hello world"))).rejects.toBeInstanceOf(PdfError);
  });
});

describe("extractTerms", () => {
  const cfg = getAiConfig({ OPENAI_API_KEY: "k", OPENAI_API_BASE_URL: "https://api.groq.com/openai/v1" });
  it("validates, coerces string numbers and verifies quotes", async () => {
    const loose = JSON.parse(JSON.stringify(SAMPLE_TERMS));
    loose.ramp[0].monthlyFee = "2,000";
    const fake: Completer = async () => "```json\n" + JSON.stringify(loose) + "\n```";
    const r = await extractTerms(cfg, { text: SAMPLE_CONTRACT_TEXT }, fake);
    expect(r.terms.ramp[0].monthlyFee).toBe(2000);
    expect(r.unverified).toEqual([]);
    expect(r.attempts).toBe(1);
  });
  it("retries once with the validation errors", async () => {
    const calls: string[] = [];
    const bad = { ...SAMPLE_TERMS, ramp: [SAMPLE_TERMS.ramp[0]] }; // gap: months 4–12 missing
    const fake: Completer = async (_c, req) => { calls.push(req.user); return JSON.stringify(calls.length === 1 ? bad : SAMPLE_TERMS); };
    const r = await extractTerms(cfg, { text: SAMPLE_CONTRACT_TEXT }, fake);
    expect(r.attempts).toBe(2);
    expect(calls[1]).toContain("Ramp covers 3 of 12 months");
  });
  it("flags a paraphrased quote instead of trusting it", async () => {
    const t = JSON.parse(JSON.stringify(SAMPLE_TERMS));
    t.overage.quote = "Overage is two dollars per thousand calls.";
    const r = await extractTerms(cfg, { text: SAMPLE_CONTRACT_TEXT }, async () => JSON.stringify(t));
    expect(r.unverified).toEqual(["overage"]);
  });
  it("parseJsonLoose ignores prose around the object", () => {
    expect(parseJsonLoose('Here you go: {"a": 1} thanks')).toEqual({ a: 1 });
    expect(coerceNumbers({ x: { amount: "$10,000" } })).toEqual({ x: { amount: 10000 } });
  });
});
