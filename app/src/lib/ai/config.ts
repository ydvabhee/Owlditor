/**
 * B6 (D10) · AI provider feature flag (owner: agent 001). Server-only — never import from client components.
 *
 *   AI_PROVIDER = anthropic | openai | gemini | groq | xai | openai_compatible
 *                 (optional: if unset, it's detected from the base URL, else from which key is present)
 *   AI_MODEL    = model id (alias: OPENAI_MODEL). Each preset has a default where the provider's docs name one
 *   AI_BASE_URL = endpoint override (aliases: OPENAI_API_BASE_URL, OPENAI_BASE_URL) — e.g. https://api.groq.com/openai/v1
 *   AI_API_KEY  = generic key; otherwise the provider's own variable, then OPENAI_API_KEY for OpenAI-style providers
 *
 *   Abhishek's setup (D10):  OPENAI_API_KEY=<groq key>  OPENAI_API_BASE_URL=https://api.groq.com/openai/v1  → Groq preset
 *
 * Endpoints and example models come from each provider's docs (KB §5, checked 2026-12-12).
 */

export type ProviderId = "anthropic" | "openai" | "gemini" | "groq" | "xai" | "openai_compatible";
export type Protocol = "anthropic" | "openai_chat";

type Preset = {
  protocol: Protocol;
  baseUrl: string | null;
  keyEnv: string | null; // provider-specific env var for the key
  defaultModel: string | null; // null → AI_MODEL is required
  jsonObjectMode: boolean; // supports response_format { type: "json_object" }
  label: string;
};

export const PRESETS: Record<ProviderId, Preset> = {
  // https://platform.claude.com/docs — model ids per Anthropic's model list
  anthropic: { protocol: "anthropic", baseUrl: "https://api.anthropic.com", keyEnv: "ANTHROPIC_API_KEY", defaultModel: "claude-sonnet-5-5", jsonObjectMode: false, label: "Anthropic Claude" },
  // OpenAI: model ids change often — set AI_MODEL explicitly.
  openai: { protocol: "openai_chat", baseUrl: "https://api.openai.com/v1", keyEnv: "OPENAI_API_KEY", defaultModel: null, jsonObjectMode: true, label: "OpenAI" },
  // https://ai.google.dev/gemini-api/docs/openai — OpenAI-compatible endpoint, example model gemini-3.8-flash
  gemini: { protocol: "openai_chat", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", keyEnv: "GEMINI_API_KEY", defaultModel: "gemini-3.8-flash", jsonObjectMode: true, label: "Google Gemini" },
  // https://console.groq.com/docs/openai + /docs/quickstart — json_object supported on all models
  groq: { protocol: "openai_chat", baseUrl: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", defaultModel: "openai/gpt-oss-120b", jsonObjectMode: true, label: "Groq" },
  // https://docs.grok.com/overview — base URL api.x.ai/v1, model grok-4.7 (chat-completions JSON mode not confirmed in docs → prompt-only JSON)
  xai: { protocol: "openai_chat", baseUrl: "https://api.x.ai/v1", keyEnv: "XAI_API_KEY", defaultModel: "grok-4.7", jsonObjectMode: false, label: "xAI Grok" },
  // Any OpenAI-compatible server: set AI_BASE_URL + AI_MODEL (+ AI_API_KEY if it needs one)
  openai_compatible: { protocol: "openai_chat", baseUrl: null, keyEnv: null, defaultModel: null, jsonObjectMode: false, label: "OpenAI-compatible" },
};

export type AiConfig = {
  provider: ProviderId;
  protocol: Protocol;
  baseUrl: string;
  model: string;
  apiKey: string | null;
  jsonObjectMode: boolean;
  label: string;
};

export class AiConfigError extends Error {}

const clean = (v: string | undefined) => {
  const s = (v ?? "").trim();
  return s && !/^(sk-ant-|sk-|gsk_|xai-)?\.\.\.$/.test(s) ? s : ""; // treat ".env.example" placeholders as unset
};

/** Known hosts → preset, so OPENAI_API_BASE_URL=https://api.groq.com/openai/v1 picks the Groq defaults. */
function presetForUrl(url: string): ProviderId | null {
  const host = (() => { try { return new URL(url).host; } catch { return ""; } })();
  if (host.endsWith("groq.com")) return "groq";
  if (host.endsWith("x.ai")) return "xai";
  if (host.endsWith("generativelanguage.googleapis.com")) return "gemini";
  if (host === "api.openai.com") return "openai";
  if (host === "api.anthropic.com") return "anthropic";
  return null;
}

/** Reads the feature flag from env. Throws AiConfigError with a fix-it message when something required is missing. */
export function getAiConfig(env: Record<string, string | undefined> = process.env): AiConfig {
  const urlOverride = (clean(env.AI_BASE_URL) || clean(env.OPENAI_API_BASE_URL) || clean(env.OPENAI_BASE_URL)).replace(/\/+$/, "");
  let raw = clean(env.AI_PROVIDER).toLowerCase();
  if (!raw) {
    raw = (urlOverride && (presetForUrl(urlOverride) ?? "openai_compatible"))
      || (clean(env.ANTHROPIC_API_KEY) ? "anthropic" : "")
      || (clean(env.GROQ_API_KEY) ? "groq" : "")
      || (clean(env.GEMINI_API_KEY) ? "gemini" : "")
      || (clean(env.XAI_API_KEY) ? "xai" : "")
      || (clean(env.OPENAI_API_KEY) ? "openai" : "")
      || "anthropic";
  }
  if (!(raw in PRESETS)) throw new AiConfigError(`AI_PROVIDER="${raw}" isn't supported. Use one of: ${Object.keys(PRESETS).join(", ")}.`);
  const provider = raw as ProviderId;
  const p = PRESETS[provider];
  const baseUrl = (urlOverride || p.baseUrl || "").replace(/\/+$/, "");
  if (!baseUrl) throw new AiConfigError(`Set AI_BASE_URL (or OPENAI_API_BASE_URL) for ${p.label}, for example http://localhost:11434/v1.`);
  const model = clean(env.AI_MODEL) || clean(env.OPENAI_MODEL) || p.defaultModel || "";
  if (!model) throw new AiConfigError(`Set AI_MODEL for ${p.label}.`);
  const apiKey =
    clean(env.AI_API_KEY) ||
    (p.keyEnv ? clean(env[p.keyEnv]) : "") ||
    (p.protocol === "openai_chat" ? clean(env.OPENAI_API_KEY) : "") ||
    null;
  if (!apiKey && provider !== "openai_compatible") {
    throw new AiConfigError(`Add your ${p.label} API key to ${p.keyEnv ?? "AI_API_KEY"} (or AI_API_KEY${p.protocol === "openai_chat" ? " / OPENAI_API_KEY" : ""}) in app/.env, then restart the server.`);
  }
  return { provider, protocol: p.protocol, baseUrl, model, apiKey, jsonObjectMode: p.jsonObjectMode, label: p.label };
}

/** Safe description for the UI/logs — never includes the key. */
export function describeAi(c: AiConfig) {
  return { provider: c.provider, label: c.label, model: c.model, baseUrl: c.baseUrl, hasKey: !!c.apiKey };
}
