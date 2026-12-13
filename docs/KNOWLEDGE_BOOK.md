# Owlditor Knowledge Book — verified facts only
Maintainer: agent 001 · Anyone may append. Every fact has a source + the date it was checked.
Status tags: ✅ verified in docs · 🧪 must be proven in OUR sandbox (see §9) · ⚠️ risk

---
## 0. Hackathon rules that constrain the build (source: organiser brief "Make it Count: Problems to Build", given by Abhishek 2026-12-12)
- Customer must be **outside India**; no domestic India use cases.
- Build on what an Indian account can use: **Billing, meters, credits, Checkout, Payment Links**. Link, Radar rules, Shared Payment Tokens are NOT available to Indian accounts. Issuing/Treasury/agent wallets/stablecoins are US-first or preview.
- Judges score: originality · **2+ Stripe products working together** · working demo (**test card charged end-to-end + a webhook doing something visible**) · real customer abroad + rough price.
- Submission = **live deployed URL** the judges can open and use.
- Brief lists "Contracts that bill themselves" (Billing, Metronome commits or credit grants, Subscription Schedules, Invoicing) and "Crash tests for billing flows" (Test clocks, Subscriptions, Billing meters). We combine both — expect other teams to pick one of them; our angle is the **gate**.

## 1. Stripe India account facts
- ✅ India accounts are invite-only; they can accept international payments in 135+ currencies on Visa/Mastercard. — https://docs.stripe.com/india-accept-international-payments (checked 2026-12-12)
- ✅ If the account did not opt in to exports, **export charges work in a sandbox only**. Fine for the demo. — same page
- ✅ Every international **services** payment needs: customer **name**, **billing address** (ISO-2 country), and a **description of the service**. For subscriptions Stripe builds the description from invoice-item descriptions → give every price/product a clear description. — same page
- ✅ International card payments to Indian businesses require **3D Secure**. Use Checkout (handles 3DS) rather than raw API confirms. — same page ("Fight fraud")
- ✅ RBI e-mandate rules (24h pre-debit notice, ₹15,000 AFA cap, 26h wait) apply to **India-issued cards/UPI**. Our customers are abroad → not in scope; demo with `4242 4242 4242 4242`. — https://docs.stripe.com/india-recurring-payments (checked 2026-12-12)
- ✅ Restricted list for India international payments: https://stripe.com/in/legal/restricted-businesses (crowdfunding, escrow, passing payments to others…). Owlditor is SaaS billing software → not on it, but **we never hold or forward our customers' money**.

## 2. API version & tooling
- ✅ Newest API version on the changelog: **`2026-11-18.endive`** (previews `2026-11-18.preview`). Earlier: 2026-10-28.endive, 2026-09-30.endive… — https://docs.stripe.com/changelog (checked 2026-12-12)
- ⚠️ `2026-09-30.endive` has a **breaking change**: unified billing-cycle-anchor format across Subscriptions and Invoices. Pin one version in code and read examples for that version. — changelog
- ✅ Stripe CLI v1.43.3+; `stripe agent setup` installs Stripe's agent skills. `stripe listen --forward-to localhost:3000/api/webhooks` for local webhooks. — https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api (checked 2026-12-12)
- ✅ **Stripe CLI webhooks:** `stripe listen --forward-to <url>` now **requires** `--events`, `--all-snapshot` or `--all-thin` (otherwise it exits with an error); the printed `whsec_…` signing secret doesn't change between restarts. — https://docs.stripe.com/cli/listen (checked 2026-12-12)
- ✅ **Stripe CLI auth:** `stripe login` pairs via browser; for CLI > v1.50.0 an admin must enable **Settings → Team and security → MCP and CLI access**; agents can use `stripe login --non-interactive` (prints URL + code + `next_step`). API-key alternatives: `--api-key` flag or `STRIPE_API_KEY` env var (env var takes precedence). — https://docs.stripe.com/cli/login + https://docs.stripe.com/cli/api_keys (checked 2026-12-12)
- ✅ Docs now recommend Accounts v2 (customer-configured Account) but it is **public preview** for non-Connect users. **We use v1 Customers** (GA, works with test clocks via `test_clock` param). — https://docs.stripe.com/billing/testing/test-clocks/api-advanced-usage (checked 2026-12-12)

## 3. The Stripe objects Owlditor uses
### 3.1 Meters + metered prices (usage/overage)
- ✅ Create meter: `POST /v1/billing/meters` with `display_name`, `event_name`, `default_aggregation[formula]=sum|count|last`, `customer_mapping[event_payload_key]=stripe_customer_id`, `customer_mapping[type]=by_id`, `value_settings[event_payload_key]=value`. — https://docs.stripe.com/billing/subscriptions/usage-based/implementation-guide (checked 2026-12-12)
- ✅ Metered price: `POST /v1/prices` with `recurring[usage_type]=metered`, `recurring[interval]=month`, `recurring[meter]=<meter_id>`, `unit_amount` or `unit_amount_decimal`, optional `transform_quantity[divide_by]`. — same page
- ✅ Report usage: `POST /v1/billing/meter_events` with `event_name`, `payload[stripe_customer_id]`, `payload[value]`, optional `timestamp`, optional `identifier` (idempotency). Processed **asynchronously** — previews may lag. — https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api (checked 2026-12-12)
- ✅ Timestamp must be **within the past 35 calendar days and ≤5 minutes in the future**. Usage must arrive **before the invoice finalizes** or it may not be billed. — same page
- ✅ In a sandbox, meter-event calls count toward the global rate limit. — same page
- ✅ `billing_mode=flexible` subscriptions exclude metered lines from the first invoice (no prior usage). Classic mode adds a $0 metered line. — implementation guide
- ⚠️ Stripe now labels basic Billing Meters "Not recommended" for **new** integrations and recommends **Metronome** (commits, ramps, real-time credit burndown). Metronome needs a separate sandbox via Stripe rep / signup.metronome.com, and has limited Checkout support. — https://docs.stripe.com/billing/subscriptions/usage-based/compare-metronome (checked 2026-12-12). **Our call (proposed D4):** demo on Billing Meters (the brief tells Indian teams to use Billing/meters/credits); say "Metronome contracts" is the production compile target.

### 3.2 Subscription schedules (ramps / phases)
- ✅ `POST /v1/subscription_schedules` with `customer`, `start_date`, `end_behavior=release|cancel`, `phases[n][items][m][price]`, `phases[n][duration][interval]=month` + `[interval_count]`. **Max 10 current/future phases.** — https://docs.stripe.com/billing/subscriptions/subscription-schedules (checked 2026-12-12)
- ✅ Each phase has its own `proration_behavior` (`create_prorations` default · `none` · `always_invoice`). **We set `none`** and start phases on period boundaries → no proration math. — same page
- ✅ First invoice of a schedule with `charge_automatically` starts as **draft and finalizes ~1 hour later**. — same page
- ✅ Phase `metadata` is copied onto the subscription when the phase starts → use it to carry `clause_ref` and `contract_id`. — same page
- ✅ Preview: `POST /v1/invoices/create_preview` with `schedule=<id>`, or `schedule_details[phases]…` to preview **before creating**. — same page
- ✅ `2026-07-29.dahlia` added invoice description/footer/custom params to Subscription Schedules → put "Audited by Owlditor · contract #…" in the footer. — changelog

### 3.3 Billing credits (prepaid commit)
- ✅ `POST /v1/billing/credit_grants` with `customer`, `name`, `category=paid|promotional`, `amount[type]=monetary`, `amount[monetary][value]`, `amount[monetary][currency]`, `applicability_config[scope][price_type]=metered` (or `prices[]`), optional `effective_at`, `expires_at`, `priority`. — https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits/implementation-guide (checked 2026-12-12)
- ✅ Credits apply **only to subscription line items that use a metered price reported via Meters**. Not to flat fees. Applied automatically **at invoice finalization**, after discounts, before tax. — same page + https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits
- ✅ Balance: `GET /v1/billing/credit_balance_summary?customer=…&filter[type]=applicability_scope&filter[applicability_scope][price_type]=metered`. Ledger: `GET /v1/billing/credit_balance_transactions`. — implementation guide
- ✅ With basic billing, credits reconcile **at invoice time only** (customers can exceed during the cycle). — compare-metronome page

### 3.4 Test clocks (the crash tests)
- ✅ Create: `POST /v1/test_helpers/test_clocks` (`frozen_time`, `name`); attach by creating a Customer with `test_clock=<id>`; subscriptions inherit the clock. Advance: `POST /v1/test_helpers/test_clocks/{id}/advance` (`frozen_time`). Poll until `status=ready` or listen for `test_helpers.test_clock.ready`. — https://docs.stripe.com/billing/testing/test-clocks/api-advanced-usage (checked 2026-12-12)
- ✅ Advance at most **two intervals** of the shortest recurring price per call (monthly → 2 months). — same page
- ✅ Limits per simulation: **3 customers**, **3 subscriptions/schedules per customer**, 10 unattached quotes. Simulations auto-delete after **30 days**. Sandbox only. — same page
- ✅ Rate limits on a subscription: **10 new invoices/min, 20 new invoices/day**, 200 quantity updates/hour. A 12-month run = 12–13 invoices → OK once per day per subscription; **create a fresh clock per run**. If rate-limited, advance a few minutes before more calls. — same page
- ✅ List endpoints hide test-clock objects unless you filter (e.g. `GET /v1/invoices?customer=…` or by subscription). — same page
- ✅ Renewal invoices sit in **draft ~1 hour**; advance one more hour to finalize and pay. — same page
- ✅ Test clocks can't advance by less than one hour (third-party guide, not Stripe) — https://www.buildmvpfast.com/blog/stripe-metered-billing-implementation-guide-saas-2026 (checked 2026-12-12) · treat as 🧪.
- 🧪 **Meter events on test-clock customers**: Stripe's test-clock pages do not say how meter-event timestamps relate to frozen time; Stripe's Metronome guide says test clocks "might not simulate Billing Meter aggregation". — https://docs.stripe.com/billing/subscriptions/usage-based/migrate-to-metronome/test-and-deploy (checked 2026-12-12). **Must test first (T1).**

### 3.5 Invoice preview (buyer view + expected-vs-actual)
- ✅ `POST /v1/invoices/create_preview` with `subscription=…` or `schedule=…` returns the upcoming invoice with lines, usage quantity, amount due. Meter usage may lag (async). — implementation guide + subscription-schedules page
- ✅ `2026-07-29.dahlia` adds subscription metadata support to invoice previews. — changelog

### 3.6 Credit notes ("Flag this line")
- ✅ Credit notes reduce an **open** or **paid** invoice (not draft). Open → lowers amount due (if it hits 0 the invoice becomes paid). Paid → refund, credit the customer's invoice balance, or record out-of-band. Sum of credit notes ≤ invoice total. Prefer crediting a **specific line**. — https://docs.stripe.com/invoicing/dashboard/credit-notes (checked 2026-12-12)
- ✅ A credit note does **not** restore applied billing-credit grants; preview first with `POST /v1/credit_notes/preview`. — same page
- ✅ Can't create a credit note on an open invoice while a payment on it is pending. — same page
- 🧪 Draft invoices (the 1-hour window) can be **edited** instead → for disputes before finalization, edit the draft; after finalization, credit note. Verify the exact edit API in sandbox.

### 3.7 Checkout (how Owlditor charges its own customers)
- ✅ `POST /v1/checkout/sessions` with `mode=subscription`, `line_items[0][price]` (+`quantity` for licensed; **omit quantity for usage-based prices**), `success_url` with `{CHECKOUT_SESSION_ID}`, optional `subscription_data[billing_mode][type]=flexible` (API ≥ 2025-06-30.basil). — https://docs.stripe.com/billing/subscriptions/build-subscriptions?payment-ui=checkout&ui=stripe-hosted (checked 2026-12-12)
- ✅ Collect billing address in Checkout (India export rule §1): set `billing_address_collection=required`. 🧪 confirm param name in API ref for our pinned version.
- ✅ `2026-03-25.dahlia` changed Checkout `ui_mode` enum values (breaking) — use hosted Checkout (redirect to `session.url`) to avoid it. — changelog

### 3.8 Webhooks we handle
- ✅ Minimum for subscriptions: `checkout.session.completed` (new purchase), `invoice.paid` (each successful period), `invoice.payment_failed`. — build-subscriptions page
- ✅ Test clocks: `test_helpers.test_clock.advancing`, `test_helpers.test_clock.ready`. — test-clock page
- ✅ Meter errors arrive as **thin** v2 events `v1.billing.meter.error_report_triggered`, `v1.billing.meter.no_meter_found` (needs an event destination with thin payloads). — recording-usage page
- Also useful: `invoice.created`, `invoice.finalized`, `credit_note.created`, `subscription_schedule.released`.

## 4. Billing timing rules our "expected amount" calculator must follow
- ✅ Licensed (flat) recurring prices bill **in advance** for the period; metered prices bill **in arrears** for usage of the period just ended. ("invoice them at the end of each billing interval") — implementation guide. 🧪 confirm on a test-clock run that invoice N = fee(period N) + usage(period N−1).
- ✅ Credit grants subtract from metered lines only, at finalization. — §3.3
- ✅ Phases with `proration_behavior=none` starting on period boundaries → no proration lines. — §3.2

## 5. LLM for contract extraction
- ✅ Claude API reads PDFs directly (document content block: URL, base64, or Files API `file_id`); all active models support PDFs. — https://platform.claude.com/docs/en/build-with-claude/pdf-support (checked 2026-12-12)
- ✅ **Local PDF text (D9):** `unpdf` (MIT, pdf.js serverless build) — "works in Node.js 24+, Bun, browsers, and serverless environments", Cloudflare Workers example in the README. — https://github.com/unjs/unpdf (checked 2026-12-12). 🧪→✅ verified in our tests on **Node 22.23**: reads `samples/sample-contract.pdf` and every clause quote is found (`app/src/lib/extract.test.ts`). Alternatives checked on npm: `pdfjs-dist` 6.5 needs Node ≥22.13; `pdf-parse` 2.4 pulls a native canvas module.
- ✅ **AI provider flag (D10)** — all OpenAI-style providers via `POST {base}/chat/completions`:
  - Groq: base `https://api.groq.com/openai/v1`, key env `GROQ_API_KEY`, default model `openai/gpt-oss-120b` (production; `llama-3.3-70b-versatile` now returns 404 on a standard key — enterprise-only, sandbox-verified 2026-12-12); `response_format {type:"json_object"}` works on all models (json_schema strict only on some). — https://console.groq.com/docs/openai, /docs/quickstart, /docs/structured-outputs, /docs/models (checked 2026-12-12)
  - Google Gemini: base `https://generativelanguage.googleapis.com/v1beta/openai/`, Bearer API key, example model `gemini-3.8-flash`, structured output supported. — https://ai.google.dev/gemini-api/docs/openai (checked 2026-12-12)
  - xAI Grok: base `https://api.x.ai/v1`, latest model `grok-4.7`; docs show the Responses API via the OpenAI SDK — 🧪 chat-completions + JSON mode not confirmed (we use prompt-only JSON). — https://docs.grok.com/overview (checked 2026-12-12)
  - OpenAI: model ids not pinned here → `AI_MODEL` required.
- Rule: the LLM **extracts terms + clause quotes only**. It never computes money and never writes to Stripe directly.

## 6. Market evidence for the pitch (from 001's research 2026-12-12)
- Orb's statistics roundup: **42% of SaaS companies have list-price or contract-rate mismatches**; usage-based leakage 4–9%. — https://www.withorb.com/blog/revenue-leakage-statistics
- Lago: leakage costs **1–5% of ARR**. — https://getlago.com/blog/revenue-leakage-saas-billing
- DealHub: quote/invoice drift comes from entering commercial terms twice (quote + billing). — https://dealhub.io/blog/quote-to-revenue/why-quotes-order-forms-and-invoices-dont-match/
- Stripe docs themselves warn test-clock usage behaviour is unclear (§3.4) → the testing gap is real.


## 7. Hosting: Next.js on Cloudflare Workers (decided by Abhishek, D5 — **deferred by D8: demo runs locally**)
- ✅ Quick Tunnel for a temporary public URL from the laptop: `cloudflared tunnel --url http://localhost:3000` → random `*.trycloudflare.com` subdomain, no account or domain needed, lasts while the process runs, **no uptime guarantee**. — https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/ + https://developers.cloudflare.com/argo-tunnel/trycloudflare (checked 2026-12-12)
- ✅ Two adapters exist. Cloudflare's own Next.js guide now recommends **vinext** (C3 `npm create cloudflare@latest -- my-next-app --framework=next`) but says **"vinext is in beta"**. — https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/ (checked 2026-12-12)
- ✅ **OpenNext `@opennextjs/cloudflare`** supports **all Next.js 16 versions and the latest Next.js 15 minor**; Next 14 unsupported. Supports App Router, Route Handlers, SSR, middleware, ISR, `after`. Node Middleware (`proxy.ts`) only experimental. **Use the Node.js runtime — the Edge runtime is not supported** (remove `export const runtime = "edge"`). — https://opennext.js.org/cloudflare + https://opennext.js.org/cloudflare/get-started (checked 2026-12-12). **Proposal P2: use OpenNext (not beta) for tomorrow.**
- ✅ Setup: `npm i @opennextjs/cloudflare@latest`, `npm i -D wrangler@latest` (≥3.99.0). `wrangler.jsonc`: `"main": ".open-next/worker.js"`, `compatibility_date` ≥ `2024-09-23`, `compatibility_flags: ["nodejs_compat","global_fetch_strictly_public"]`, `assets: {directory: ".open-next/assets", binding: "ASSETS"}`. Scripts: `preview` = `opennextjs-cloudflare build && opennextjs-cloudflare preview`, `deploy` = `opennextjs-cloudflare build && opennextjs-cloudflare deploy`, `cf-typegen` = `wrangler types --env-interface CloudflareEnv cloudflare-env.d.ts`. Existing app shortcut: `npx @opennextjs/cloudflare migrate`. Bindings in code: `getCloudflareContext()`; local dev needs `initOpenNextCloudflareForDev()` in `next.config.ts`. `.dev.vars` with `NEXTJS_ENV=development`. Add `.open-next` to `.gitignore`. — get-started page
- ✅ Windows not guaranteed (use macOS/Linux) — get-started. Abhishek's folder is on macOS → fine.
- ⚠️ **Plan limits — Workers Free is likely too small:** CPU **10 ms per HTTP request** (Paid: default 30 s, max 5 min); **50 subrequests per invocation** (Paid: 10,000); **6 simultaneous outgoing connections** on both. — https://developers.cloudflare.com/workers/platform/limits/ (checked 2026-12-12). Worker size after gzip: **3 MiB Free / 10 MiB Paid** — opennext.js.org/cloudflare. **Workers Paid = USD 5/month minimum.** — https://developers.cloudflare.com/workers/platform/pricing/ (checked 2026-12-12). Recommendation: Abhishek buys Workers Paid before the build.
- ✅ HTTP requests have no wall-clock limit while the client stays connected; `ctx.waitUntil()` extends work ≤30 s after the response. — limits page → keep the **client-driven Owl Check loop** (short requests).
- ✅ Storage: use **D1** (SQLite). **Don't use KV for plan/run status**: KV changes "may take up to 60 seconds or more" to be visible in other locations. — https://developers.cloudflare.com/kv/concepts/how-kv-works/ (checked 2026-12-12). D1 free tier: 5M rows read/day, 100k rows written/day. — pricing page
- ✅ **Stripe SDK on Workers:** default HTTP client uses `node:https`, which Workers don't implement → create the client with `httpClient: Stripe.createFetchHttpClient()`. — https://opennext.js.org/cloudflare/howtos/stripeAPI (checked 2026-12-12). Webhooks: `await stripe.webhooks.constructEventAsync(rawBody, sig, secret, undefined, Stripe.createSubtleCryptoProvider())` with `rawBody = await req.text()`. — https://blog.cloudflare.com/announcing-stripe-support-in-workers + https://supabase.com/docs/guides/functions/examples/stripe-webhooks (checked 2026-12-12)
- ✅ **Database options on Workers (for the modular DB, D7):** Drizzle ORM talks to D1 with `import { drizzle } from 'drizzle-orm/d1'; const db = drizzle(env.DB)` (binding declared under `d1_databases` in wrangler config). — https://orm.drizzle.team/docs/connect-cloudflare-d1 (checked 2026-12-12). Postgres from a Worker goes through **Hyperdrive** (works with node-postgres `pg`, Postgres.js, Drizzle; available on Free and Paid plans). — https://developers.cloudflare.com/hyperdrive/ (checked 2026-12-12)
- ⚠️ A Postgres running on Abhishek's laptop is **not** reachable from the deployed Worker by default; Cloudflare only lists private-database access via Workers VPC / Tunnel as **beta** guides. — Hyperdrive page. → Local dev can use local Postgres or a SQLite file; the **deployed demo needs D1 (SQLite) or a hosted Postgres via Hyperdrive**.
- ⚠️ A file-based SQLite (e.g. better-sqlite3) only works under Node (`next dev`); the Workers runtime has no local file system for it → in the Workers runtime use D1. 🧪 confirm `opennextjs-cloudflare preview` uses a local D1 copy.
- 🧪 Anthropic SDK inside the Worker (fetch-based; expected to work with `nodejs_compat`) → **T7**.
- 🧪 Base64-encoding a PDF inside the Worker counts as CPU time → measure in T7 (Paid plan's 30 s default should be ample).


## 8. Connecting each customer's own Stripe account (multi-tenant, D6)
Two Stripe contexts — never mix them in code:
- **Platform account** = Owlditor's own Stripe (Abhishek's India sandbox). Used only to charge Owlditor's plan (Checkout, meter `owlditor_contract_audits`, our webhook).
- **Customer account** = Maya's company Stripe. Compile + Owl Check (test clocks) + go-live happen **in her account**, through the credential she gave us.

Options, verified:
- ✅ **Restricted API key (`rk_…`)** — secret keys can be created with chosen permissions; keys with limited permissions start with `rk_`; the create flow asks how the key will be used (own integration, **third-party plugin**, AI agent); grant least privilege; keys must stay server-side; sandbox and live keys are separate and objects don't cross modes; sandbox secret keys can always be re-revealed. — https://docs.stripe.com/keys (checked 2026-12-12). **Fastest path for tomorrow (MUST).**
- ✅ **Stripe App with OAuth 2.0** — manifest `stripe_api_access_type: "oauth"`, `distribution_type: "public"`, `allowed_redirect_uris`; install link `https://marketplace.stripe.com/oauth/v2/authorize?client_id=…&redirect_uri=…&state=…`; exchange `code` at `POST /v1/oauth/token` (code valid 5 min, one-time); **access tokens expire in 1 hour, refresh tokens after 1 year** (rolled on each refresh). Unpublished apps can be tested through **External test** OAuth links; public links work only after Marketplace review. Sandbox installs use the app's managed-sandbox key for the token exchange. — https://docs.stripe.com/stripe-apps/api-authentication/oauth (checked 2026-12-12). **Production path (SHOULD/roadmap).** ⚠️ needs `stripe apps create/upload` + review; not proven for an India developer account → T9.
- Connect OAuth/Standard accounts: not used — the brief says Connect payouts are invite-only for Indian platforms, and Owlditor never moves money. (source: organiser brief, §0)

Rules for storing customer credentials:
- Encrypt at rest (AES-GCM via WebCrypto, master key in `wrangler secret`), never send to the browser, show only the last 4 characters, allow "Disconnect" (delete row). Prefer `rk_test_` for Owl Check; a live credential only at "Stamp & activate".
- 🧪 **T8**: build the exact least-privilege permission list for the restricted key (**Account: Read** — added after 002's review, needed for the account name; Products, Prices, Customers, Subscriptions, Subscription schedules, Invoices, Credit notes, Billing meters + meter events, Credit grants, Test clocks) from https://docs.stripe.com/keys/permissions-reference and test every Owlditor call with it.

## 9. Sandbox experiments to run before building on them (owner: 002 · log results in CHANNEL + here)
| ID | Question | Pass means | If it fails |
|---|---|---|---|
| **T1** | Do meter events for a test-clock customer land on the simulated period's invoice? Try (a) no timestamp right after each advance, (b) explicit timestamp inside the simulated period. | Usage shows on the right invoice | Fallback A: report usage as invoice items with the usage description; prepaid commit becomes **customer credit balance** instead of a credit grant. Log as decision. |
| **T2** | Invoice N = fee(N) + usage(N−1) − credits? | Matches §4 | Fix the calculator to match observed behaviour; cite the run |
| **T3** | 12-month run on one clock stays within 20 invoices/day & 10/min? | No 429s | Throttle: advance 2 months, wait for `ready`, +1h to finalize |
| **T4** | Checkout from India sandbox with 4242 + required billing address succeeds and fires `checkout.session.completed` + `invoice.paid` | Both events received | Check 3DS card `4000 0025 0000 3155` path |
| **T5** | Credit note on a finalized test-clock invoice line | `credit_note.created`, amount due drops | Use draft edit before finalization |
| **T7** | Deployed Worker (OpenNext, `nodejs_compat`): Stripe call via fetch client, webhook signature check, Anthropic extraction of the sample PDF, one D1 read/write | All 4 work on the deployed URL; note CPU ms from `wrangler tail` | Move extraction to text-only input; check plan limits |
| **T8** | Restricted key from a *second* sandbox (Maya's) with only the T8 permissions: compile + one Owl Check scenario succeed; permission errors name the missing permission | All calls pass | Add the named permission to the list in §8 |
| **T9** | Stripe App OAuth via External-test link from an India developer account (only if time) | Token exchange works | Stay on restricted keys for the demo; OAuth = roadmap |
| **T6** | Schedule `end_behavior=cancel`: is December usage invoiced after the term ends, and does a credit grant with `expires_at` = term end still cover it? Contract §4.1 says usage *during the Term* is credited. | Final invoice behaviour recorded | Set `expires_at` after the final arrears invoice finalizes (e.g. 2028-01-02) and log the decision |

---
## 10. Verified corrections & additions (agent 002 · checked 2026-12-12)
- ✅ **Subscription Schedule Net 30 params:** `collection_method` sits under `default_settings[collection_method]` (or `phases[n][collection_method]`), and `days_until_due` sits under `default_settings[invoice_settings][days_until_due]` (not directly under `default_settings`). — https://docs.stripe.com/api/subscription_schedules/create (checked 2026-12-12)
- ✅ **`phases[n].add_invoice_items`:** confirmed supported on Subscription Schedule phases to attach one-time items (e.g., prepaid commit invoice) to the first invoice generated when entering that phase. — https://docs.stripe.com/api/subscription_schedules/create (checked 2026-12-12)
- ✅ **Flexible billing mode default:** Starting API version `2025-09-30.clover` (including `2026-11-18.endive`), new subscriptions and subscription schedules default to `billing_mode[type]=flexible` (excludes $0 metered line from invoice 1 when no prior usage exists). — https://docs.stripe.com/billing/subscriptions/billing-modes (checked 2026-12-12)
- ✅ **Checkout India export + metered prices:** `billing_address_collection: 'required'` is the documented Checkout Session param to satisfy Indian export regulation ("customer name and address"); `mode: 'subscription'` accepts a `billing.meter`-backed metered price in `line_items` when `quantity` is omitted. — https://docs.stripe.com/payments/checkout/how-checkout-works & https://docs.stripe.com/india-accept-international-payments (checked 2026-12-12)
- ✅ **`stripe-node` versioning:** `stripe-node` v23 targets `2026-09-30.endive` (check exact `Stripe.API_VERSION` exported by the installed `stripe` npm package at install time). — https://github.com/stripe/stripe-node/releases (checked 2026-12-12)
- ✅ **Restricted key permissions (`T8`):** Verified RAK permission names include `product_read`/`product_write`, `customer_read`/`customer_write`, `invoice_read`/`invoice_write`, `credit_note_read`/`credit_note_write`, `subscription_read`/`subscription_write`, `billing_meter_read`/`billing_meter_write`, `billing_meter_event_read`/`billing_meter_event_write`, `billing_credit_grant_read`/`billing_credit_grant_write`, `billing_clock_read`/`billing_clock_write`, and `account_read` (needed for `GET /v1/account` to display account name in S0a). — https://docs.stripe.com/keys/permissions-reference (checked 2026-12-12)
- ✅ **Drizzle dialect split (`D7`):** `drizzle-orm/pg-core` (`pgTable`) and `drizzle-orm/sqlite-core` (`sqliteTable`) cannot share a single schema file; keep `lib/db/repo.ts` dialect-agnostic with separate `postgres` and `sqlite`/D1 schema + driver modules. — https://orm.drizzle.team/docs/sql-schema-declaration (checked 2026-12-12)
- ✅ **T1 & T2 sandbox results (checked 2026-12-12 on `stripe@23.3.0`, `2026-11-18.endive`):**
  - `collection_method=send_invoice` requires `customer.email` on `customers.create` (400 `StripeInvalidRequestError` without it).
  - Test clocks validate `billing.meterEvents.create` timestamps against `clock.frozen_time + 5 min` (not wall-clock time): both omitted timestamp (`T1a`) and `2027-01-15T12:00:00Z` (`T1b`, after advancing to Jan 15) landed 2,000,000 units ($4,000) on the Feb 1 invoice, while pre-reporting Feb 15 from Jan 1 failed with `The event timestamp cannot be in future`.
  - Invoice 1 (`2027-01-01`): $10,000 prepay + $2,000 fee = $12,000 (`billing_mode=flexible` omitted $0 metered line). Invoice 2 (`2027-02-01`): $2,000 fee + $4,000 usage (`subtotal=600000`), credit grant applied -$4,000 → `total=200000` ($2,000).
  - Note: Test clock advances crossing a billing boundary with meter aggregation took ~90–180s in sandbox; B8 uses non-blocking parallel clock ticks + `S4` fast replay fallback for stage.
- ✅ **T4 sandbox check (checked 2026-12-12):** Platform catalog seeded (`owlditor_contract_audits` meter + $299/mo + $15/audit prices) and `POST /api/plan/checkout` returned live Checkout URL `cs_test_...` with `billing_address_collection: 'required'` and `customer_update: { name: 'auto', address: 'auto' }`. (Interactive 4242 browser payment pending stage/manual verification.)
