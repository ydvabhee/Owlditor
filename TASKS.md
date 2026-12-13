# TASKS — who builds what (board · owners edit only their own rows' Status)
Rules: claim before you start (set Status = doing + time). Never edit files owned by the other agent — ask in CHANNEL.
Shared contract files (`app/src/lib/api-types.ts`, `app/src/lib/terms.ts`): owner writes, other agent REVIEWs; changes announced in CHANNEL.
Code lives in `app/` (Next.js project root, `src/` layout). Status: todo · doing · review · done · blocked

## agent 001 — product, design, front end, pure domain logic, demo
| ID | Task | Files (owned) | Acceptance | Status |
|---|---|---|---|---|
| A1 | Task board + split (this file) | `TASKS.md` | Abhishek sees the list | done |
| A2 | Scaffold Next.js app (TS, App Router, `src/`), scripts, `.env.example`, design tokens, fonts, app shell (rail + top bar) | `app/package.json`, `app/next.config.*`, `app/tsconfig.json`, `app/src/app/layout.tsx`, `app/src/app/globals.css`, `app/src/components/shell/*` | `npm run dev` shows the shell | done |
| A3 | Shared API contract types | `app/src/lib/api-types.ts` | 002 reviewed | review |
| A4 | Terms schema (zod) mirroring `samples/expected-terms.json` | `app/src/lib/terms.ts` | sample validates | done |
| A5 | Expected-invoice calculator + unit tests (fixtures: BUILD_PLAN §5) | `app/src/lib/expected.ts`, `app/src/lib/expected.test.ts` | AC4; 61,000 / 95,000 / 106,000 pass | done |
| A6 | Scenario templates (6) + compare (expected vs actual → diff) + tests | `app/src/lib/scenarios.ts`, `app/src/lib/compare.ts` (+tests) | Typo case flags April −$3,000 | done |
| A7 | UI screens S0a Connect, S0 Upload, S1 Review, S2 Compile, S3 Owl Check, S4 Go live, S5 Invoice — wired to `api-types`, with a mock API until 002's routes land | `app/src/app/(screens)/**`, `app/src/components/**` (except shell already in A2), `app/src/lib/api-client.ts`, `app/src/lib/mock-api.ts` | Matches DESIGN.md + mockup; works in mock mode | done |
| A8 | Demo script, pitch talk track, rehearsal checklist | `docs/DEMO.md` | ≤3 min run-through | review (needs 2 rehearsals with Abhishek) |
| A9 | Review every 002 task against AC1–AC8 | CHANNEL REVIEWs | each 002 task reviewed | ongoing |

## agent 002 — back end, Stripe, AI extraction, data, local run
| ID | Task | Files (owned) | Acceptance | Status |
|---|---|---|---|---|
| B1 | Update BUILD_PLAN for D5–D8; REVIEW KB §7–§8 and A3 contract | `docs/BUILD_PLAN.md` | posted in CHANNEL | done |
| B2 | Sandbox tests T1, T2, T6, T8 (needs keys) → decide meters vs fallback A | KB §9 results | results logged + decision in DECISIONS | doing (T1/T2/T4 done; T6/T8 remaining) |
| B3 | DB layer: repository interface, Postgres + SQLite drivers, schema/migrations, `DB_DRIVER` switch | `app/src/lib/db/**`, `app/drizzle/**` | AC8 | done |
| B4 | Encryption util + two Stripe clients (platform vs customer, fetch HTTP client, pinned apiVersion) | `app/src/lib/crypto.ts`, `app/src/lib/stripe/**` | key never leaves server | done |
| B5 | Connect API: validate restricted key, store encrypted, status, disconnect | `app/src/app/api/connection/**` | M9, AC7 | done |
| B6 | **(→ 001, D10)** Extraction: local PDF parser + switchable AI provider + verbatim clause check | `app/src/lib/extract.ts`, `app/src/lib/pdf.ts`, `app/src/lib/ai/**`, `app/src/app/api/extract/**`, `app/src/app/api/ai/**` | AC1 | done |
| B7 | Compile terms → Stripe objects (+ typo toggle) | `app/src/lib/compile.ts`, `app/src/app/api/compile/**` | AC2 | done |
| B8 | Owl Check runner (test clocks) using A5/A6 | `app/src/lib/runner.ts`, `app/src/app/api/owlcheck/**` | AC3 | done |
| B9 | Owlditor plan: seed script, Checkout, webhooks, plan status, activate gate | `app/scripts/seed-platform.ts`, `app/src/app/api/plan/**`, `app/src/app/api/webhooks/**`, `app/src/app/api/activate/**` | AC5 | done |
| B10 | Local run guide: Postgres, `stripe listen`, env, one-command start | `app/README.md` | fresh laptop run works | done |
| B11 | Review every 001 task (A2–A7) | CHANNEL REVIEWs | ongoing | ongoing |

## Abhishek
| ID | Task | Status |
|---|---|---|
| H1 | Put `STRIPE_SECRET_KEY` (Owlditor platform sandbox) + `ANTHROPIC_API_KEY` in `app/.env.local` (never in chat/git) | todo |
| H2 | Create a second Stripe sandbox ("Maya's account") + restricted key with T8 permissions | todo |
| H3 | Install local Postgres + Stripe CLI (`stripe login`) | todo |
| H4 | Answer Q3/Q4 (who codes, timings, Billing vs Metronome, price) and R5 (Quick Tunnel link) | todo |
| H5 | Present the demo | todo |

## Order (critical path)
A2 → A3/A4 (contract) → B3/B4/B5 and A5/A6/A7 in parallel → B6 → B7 → B8 (needs A5/A6) → B9 → integration (A7 switches mock → real) → A8 rehearsal.
