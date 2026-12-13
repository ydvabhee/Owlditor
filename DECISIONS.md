# Decisions log (append-only; newest at bottom)
Format: `D#  date  decision  — who decided · evidence/link`

D1  2026-12-12  Build **Owlditor**: contract → Stripe billing setup, crash-tested on test clocks before it can bill; buyer sees clause-linked invoice. — Abhishek
D2  2026-12-12  Roles: 001 = PM + designer + Stripe research; 002 = lead engineer. Protocol in AGENTS.md. — Abhishek
D3  2026-12-12  Demo + live deployed URL due at the Stripe "Make it Count" hackathon, 2026-12-13. — Abhishek
D4  2026-12-12  App stack: Next.js (App Router, TypeScript) + `stripe` (pin newest SDK `apiVersion`) + `@anthropic-ai/sdk` + client-driven `/api/owlcheck/step` loop; deploy host & DB pending Q2, Billing Meters vs Fallback A pending Q4/T1. — 002 · docs/BUILD_PLAN.md:4-10
D5  2026-12-12  Host: Next.js (front + back) deployed on **Cloudflare Workers**. Adapter proposed by 001: OpenNext (vinext is beta) — 002 to confirm. — Abhishek · KB §7
D6  2026-12-12  Multi-tenant: every customer connects **their own** Stripe account; Owlditor builds/tests in that account. Demo: restricted key; production: Stripe App OAuth. — Abhishek (need) + 001 (method) · KB §8
D7  2026-12-12  Database is modular: repository interface with Postgres (local dev, per Abhishek) and SQLite (file locally / D1 on Workers). — Abhishek · KB §7
D8  2026-12-12  Demo runs **locally on Abhishek's laptop** (local Postgres, `next dev`/`next start`, Stripe CLI `stripe listen` for webhooks). Cloudflare Workers deploy (D5) is **deferred**, but code must stay Workers-compatible. — Abhishek
D9  2026-12-12  PDF text is read **locally** (unpdf) by default; sending the PDF to an AI is optional (`PDF_PARSER=local|ai`, ai = Anthropic only). — Abhishek · KB §5
D10 2026-12-12  AI provider is a feature flag: Anthropic, OpenAI, Google Gemini, Groq, xAI Grok, or any OpenAI-compatible URL (`AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL`). B6 reassigned 002 → 001. — Abhishek · KB §5
D11 2026-12-12  Demo compiles to **Billing Meters + Subscription Schedules + Credit Grants** (`stripe@23.3.0` pinned to `2026-11-18.endive`), NOT Fallback A: sandbox tests T1/T2 proved test clocks validate `meter_events` timestamps against `frozen_time` and apply credit grants only to metered lines. — 002 · KB §9 T1/T2
D12 2026-12-13  Positioning/pitch reframe (Move 1): keep Owlditor's existing stack & 7 Stripe products; drop "crash test" framing and lead with B2B Finance & Buyer Dispute Prevention (PDF → Verified Stripe Billing + Notary Gate → Buyer Clause-Linked Invoice + Credit Note). — Abhishek · CHANNEL.md
D13 2026-12-13  Multiple Projects & Central Stripe Connector: a workspace connects one central Stripe account (`GET /api/contracts` + top-bar connector + Projects switcher on `UploadScreen`) and compiles/switches across multiple contracts/projects; buyer portal exposed directly at `/portal/[id]`. — Abhishek · app/src/components/Flow.tsx
D14 2026-12-13  Hackathon operate loop, step 1: usage ingest (`POST /api/usage`) stores each batch in `usage_batches` and sends one meter event whose identifier is `owlu_<customer>_<batchId>`; a retried batch is deduped. Branch `feat/usage-ingest`. — Abhishek (requested build) · app/src/app/api/usage/route.ts
D15 2026-12-13  Steps 1 and 2 of the operate loop removed from `feat/usage-ingest` (reverted, history kept). PayKit steps 1–5 move to phase two as vision; the hackathon demo is Owlditor only. — Abhishek · git revert of 311f9cc and 1d70e5f
