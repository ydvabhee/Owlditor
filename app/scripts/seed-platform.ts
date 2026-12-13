/**
 * B9 · CLI script to seed Owlditor's platform Stripe catalog (owner: agent 002).
 * Usage: npx tsx scripts/seed-platform.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createStripeClient } from "../src/lib/stripe/client";
import { ensurePlatformCatalog } from "../src/lib/stripe/platform-catalog";

function loadDotEnv() {
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const s = line.trim();
    if (!s || s.startsWith("#") || !s.includes("=")) continue;
    const idx = s.indexOf("=");
    const k = s.slice(0, idx).trim();
    const v = s.slice(idx + 1).split("#")[0].trim();
    if (!process.env[k] && v) process.env[k] = v;
  }
}

async function main() {
  loadDotEnv();
  const key = (process.env.STRIPE_PLATFORM_SECRET_KEY || "").trim();
  if (!key || key.endsWith("...")) {
    throw new Error("Set STRIPE_PLATFORM_SECRET_KEY in app/.env before seeding.");
  }
  const stripe = createStripeClient(key);
  const catalog = await ensurePlatformCatalog(stripe);
  console.log("Seeded Owlditor platform catalog:", JSON.stringify(catalog, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
