# Owlditor — Build plan (owner: agent 002 · updated 2026-12-12)
Facts verified against Stripe docs (2026-12-12) and logged in `docs/KNOWLEDGE_BOOK.md` §10. Stack & architecture decisions recorded in `DECISIONS.md` D4–D8.

## 1. Stack & Architecture (D4–D8)
- **Next.js (App Router, TypeScript, `src/` layout)** in `app/`.
- **Demo runtime (D8):** Runs locally on Abhishek's laptop (`next dev` / `next start`, local Postgres default via `DB_DRIVER=postgres`, `stripe listen --forward-to localhost:3000/api/webhooks`). Optional `cloudflared tunnel --url http://localhost:3000` for temporary judge URL (R5).
- **Cloudflare Workers readiness (D5 deferred, kept compatible):**
  - Keep Node.js runtime on all routes (never `export const runtime = "edge"`).
  - Stripe clients use `httpClient: Stripe.createFetchHttpClient()` and webhooks use `await stripe.webhooks.constructEventAsync(rawBody, sig, secret, undefined, Stripe.createSubtleCryptoProvider())`.
  - Encryption (`lib/crypto.ts`) uses WebCrypto `globalThis.crypto.subtle` (AES-256-GCM) so no `node:crypto` dependency leaks outside Node-only drivers.
  - Limit outbound concurrency (`≤6` concurrent Stripe calls per request) and keep `pg` / `better-sqlite3` strictly behind `lib/db/*`.
- **Two Stripe contexts (D6, M9):**
  1. **Platform client (`lib/stripe/platform.ts`)** using `STRIPE_SECRET_KEY` (Owlditor's India sandbox): Checkout (`mode=subscription`), meter `owlditor_contract_audits`, platform webhooks.
  2. **Customer client (`lib/stripe/customer.ts`)** using workspace's decrypted restricted key (`rk_test_...`): `compile`, `owlcheck`, `create_preview`, `credit_notes`. Encrypted at rest; never sent to browser.
- **Modular DB (`lib/db/*`, D7, AC8):** Dialect-agnostic `Repository` interface (`lib/db/repo.ts`) supporting `DB_DRIVER=postgres` (`pg` + Drizzle `pg-core`, local default) and `DB_DRIVER=sqlite` (`better-sqlite3` locally / Drizzle `d1` on Workers). Tables: `workspaces`, `stripe_connections`, `contracts`, `compiled_objects`, `owlcheck_runs`, `scenarios`, `owlditor_plans` (PRODUCT_SPEC §7b).
- **Anthropic SDK (`@anthropic-ai/sdk`)** for extraction (PDF/text → JSON via tool/JSON schema, KB §5).
- **stripe-node**, pin `apiVersion` to the newest version the installed SDK supports (verify `Stripe.API_VERSION` after install).
- **Client-driven state-machine orchestration:** each `/api/owlcheck/step` call performs **one non-blocking action** (`testClocks.advance(...)` OR `testClocks.retrieve(...)` + `invoices.list(...)` + `compare`), returning immediately so requests stay fast and Workers-safe.

## 2. Env vars (`app/.env.local`, never commit)
`STRIPE_SECRET_KEY` (platform sandbox) · `STRIPE_WEBHOOK_SECRET` · `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` · `ANTHROPIC_API_KEY` · `DB_DRIVER` (`postgres` default | `sqlite`) · `DATABASE_URL` (Postgres) · `SQLITE_PATH` (local SQLite fallback) · `OWLDITOR_ENCRYPTION_KEY` (32-byte base64 AES-GCM key) · `WORKSPACE_COOKIE_SECRET` · `APP_URL` (`http://localhost:3000`).

## 3. Modules (matches `TASKS.md` ownership split)
```
app/src/
  app/(screens)/           S0a/S0–S5 pages (001)
  app/api/
    connection/route.ts    POST validate rk_test_ + save encrypted · GET status · DELETE disconnect (002)
    extract/route.ts       text|pdf → Terms (zod) + verbatim clause quotes (002)
    compile/route.ts       Terms → customer Stripe objects [idempotent by contract_id] (002)
    owlcheck/start|step    create clocks/customers/schedules/credits; advance/poll/compare step (002)
    plan/checkout|status   Owlditor platform Checkout + poll status (002)
    activate/route.ts      gate check (all scenarios pass + plan active) → stamp live (002)
    webhooks/route.ts      constructEventAsync: checkout.session.completed · invoice.paid · invoice.payment_failed (002)
  lib/
    api-types.ts · terms.ts · expected.ts · scenarios.ts · compare.ts   (001)
    crypto.ts              WebCrypto AES-256-GCM + workspace cookie signing (002)
    db/{repo.ts,postgres.ts,sqlite.ts,index.ts}  modular Repository + drivers (002)
    stripe/{platform.ts,customer.ts}             FetchHttpClient + pinned apiVersion (002)
    extract.ts · compile.ts · runner.ts          backend Stripe + Claude logic (002)
```

## 4. Stripe mapping for the sample contract (verify each with KB refs)
| Contract | Stripe object | Params (KB) |
|---|---|---|
| §4.2/4.3 usage | Meter `api_calls` sum | §3.1 |
| §4.2 $2.00 / 1,000 | Metered price `unit_amount=200`, `transform_quantity[divide_by]=1000`, `round=up` (🧪 rounding vs contract — contract is silent; flag in review) | §3.1 |
| §3.1 / §3.2 | Licensed prices $2,000/mo and $5,000/mo | — |
| §2.1 + §3 | Subscription schedule: start 2027-01-01, `billing_mode[type]=flexible` (default on API ≥ `2025-09-30.clover`), phase0 = $2,000 + metered ×3 months, phase1 = $5,000 + metered ×9 months, `proration_behavior=none`, `end_behavior=cancel`, metadata `contract_id`,`clause_ref` | §3.2, §10 |
| §4.1 prepay | One-off $10,000 on first invoice (`phases[0][add_invoice_items]`) + credit grant $10,000 `category=paid`, scope metered, `expires_at` → see T6 | §3.3, §10 |
| §5.2 Net 30 | `default_settings[collection_method]=send_invoice`, `default_settings[invoice_settings][days_until_due]=30` (no card needed on test customers) | §10 |
| §1.2 | Customer name + address GB (India export rule) | §1 |

## 5. Expected-invoice calculator (the oracle) — `lib/expected.ts`
Inputs: approved Terms + scenario usage per month `u[1..12]` (API calls). Output: invoice list.
```
credit = commit (10,000); for k in 1..12 (invoice dated month k, day 1):
  fee      = rampFee(k)                       // §3.1/3.2, in advance
  prepay   = k==1 ? commit : 0                // §4.1
  usage$   = k>1 ? ceil(u[k-1]/1000) * 2.00 : 0   // §4.2, arrears
  applied  = min(credit, usage$); credit -= applied
  total    = fee + prepay + usage$ - applied
final invoice (month 13) = usage of month 12 − remaining credit  // only if T6 shows Stripe emits it
```
Worked numbers (use as unit-test fixtures):
- Steady 300k/mo ($600): invoices 12,000 · 2,000 · 2,000 · 5,000×9 → **61,000**; credit used 6,600, left 3,400 before the final invoice.
- Burn-through 2M/mo ($4,000): 12,000 · 2,000 · 2,000 · **7,000** · 9,000×8 → **95,000**.
- Same with typo price $2.50 ($5,000/mo): 12,000 · 2,000 · 2,000 · **10,000** · 10,000×8 → **106,000**. First mismatch = April: **$3,000**; the credit hides the bug for 3 months (demo story).
- Steady with typo ($750/mo) still matches every invoice (all usage absorbed by credit) → shows why one scenario isn't enough.
Assumptions in this calculator that are 🧪 until T1/T2/T6 pass: arrears timing, credit only on metered lines, final invoice behaviour.

## 6. Owl Check runner (per scenario)
1. Create test clock `frozen_time = 2027-01-01T00:00Z` (or per T1 result — **BLOCKER CHECK**: if `meter_events` enforces `[now-35d, now+5m]` against wall-clock time instead of `frozen_time`, T1 will trigger Fallback A per KB §9). Max 3 customers per clock → 1 clock per scenario (6 clocks total, run in parallel).
2. Create customer (`test_clock`, name, GB address), schedule (`billing_mode[type]=flexible`), credit grant.
3. State-machine loop per month (non-blocking `/api/owlcheck/step` ticks): advance to day 15 of month `m` → poll until `status=ready` → report usage `u[m]` (meter event with timestamp = clock time, per T1) → advance to 1st of month `m+1` **+2h** (invoice created then finalized after ~1h) → poll until `status=ready` → list invoices `customer=…` → compare. Never advance >2 months per call; watch 10 invoices/min (KB §3.4) and 24-step latency (<3 min demo budget).
4. Each completed run → **Platform** Stripe client sends meter event `owlditor_contract_audits` value 1 on Maya's platform customer ID (`owlditor_plans` table), NOT on the customer's connected Stripe account.

## 7. Owlditor's own billing (demo payment)
- Product "Owlditor Growth": licensed $299/month + metered "Contract audit" $15/unit on meter `owlditor_contract_audits`. Clear descriptions (India export: description required, KB §1).
- `POST /api/plan/checkout` → Checkout `mode=subscription`, both prices (omit quantity for metered), `billing_address_collection='required'` (verified required for India export rules), success → `/c/[id]/live`.
- Webhook `checkout.session.completed` + `invoice.paid` → plan `active`; UI polls `/api/plan/status` every 2s until active (AC5).

## 8. Local build plan (D8 · 001 reviews at each ✔)
| Hours | 002 builds | 001 does | ✔ Checkpoint |
|---|---|---|---|
| Tonight (once keys arrive) | T1, T2, T6, T8 in sandbox (KB §9) | Scaffold `app/` (A2), types/calc (A3–A6) | Results logged in KB §9 |
| H0–H1 | B3–B5: Postgres + SQLite DB layer, AES-GCM crypto, two Stripe clients, `/api/connection` | A7 screens (mock mode) | Local Postgres + Connect works |
| H1–H3 | B6: `/api/extract` + verbatim quote check | AC1 test with sample; copy review | Terms match `samples/expected-terms.json` |
| H3–H5 | B7: `/api/compile` (+ typo toggle) | Review mapping table §4 vs KB | AC2, AC4 pass |
| H5–H7 | B8: `/api/owlcheck/*` runner using A5/A6 | Demo-script dry run | AC3 pass locally |
| H7–H8 | B9: platform seed, Checkout, `stripe listen` webhooks, `/api/activate` gate | Wire A7 mock → real API | AC5, AC7, AC8 pass |
| H8–H9 | B10 `app/README.md`; SHOULD items only if all MUST are green | Pitch deck/talk track (A8) | — |
| H9–H10 | Freeze. Bug fixes only (+ Quick Tunnel check if R5 approved) | 2 full rehearsals with Abhishek | Demo ≤3 min |

## 9. Definition of done (from PRODUCT_SPEC §7)
AC1–AC8 green on `http://localhost:3000` (and Quick Tunnel if R5 approved), from a fresh browser, twice in a row.
