# Owlditor — Product spec (owner: agent 001 · v1 · 2026-12-12)
Facts marked [KB §x] are verified in docs/KNOWLEDGE_BOOK.md. Anything marked HYPOTHESIS is our guess and must be labelled as such in the pitch.

## 1. One sentence
**After a 3-minute demo, judges should believe that Owlditor makes it impossible for a signed contract to bill the wrong amount — because every contract is crash-tested on Stripe before it can charge anyone.**

## 2. The story (ABT)
- **And:** B2B SaaS companies sign custom contracts (ramps, prepaid commits, overage) and bill them on Stripe.
- **But:** finance re-types those terms by hand, and 42% of SaaS companies have list-price or contract-rate mismatches [KB §6]. Mistakes surface on the customer's invoice — as disputes, credits, or silent leakage.
- **Therefore:** Owlditor reads the signed contract, builds the Stripe billing, runs 12 months of edge cases on test clocks, and **won't let billing go live until every simulated invoice matches the contract**. The customer then sees each invoice line with the clause that caused it.

Tagline: **"No clause, no charge."**

## 3. Who pays (customer outside India)
- **Buyer persona — "Maya", RevOps / finance lead** at a US/UK/EU B2B SaaS company (≈50–500 staff) that sells negotiated annual contracts with usage components and bills on Stripe Billing. Job: "launch each new contract without billing mistakes, without an engineer."
- **End-user persona — "Dan", accounts-payable at Maya's customer.** Job: "understand and approve this invoice fast." Dan sees the clause-linked invoice view.
- **Owlditor's own price (HYPOTHESIS, for the pitch):** *Growth* **$299/month** platform fee + **$15 per contract audited** (metered). Rationale to say out loud: one prevented billing error on a $60k contract pays for a year.

## 4. How the product works (the steps the user sees)
0. **Connect Stripe** (once per workspace, D6) — Maya connects **her company's** Stripe account. Demo: paste a restricted sandbox key (`rk_test_…`) with the listed permissions; production: "Install the Owlditor Stripe App" (OAuth). Everything Owlditor builds and tests lives in **her** account; Owlditor's own plan is billed from **Owlditor's** account. [KB §8]
1. **Upload** a signed order form (PDF or pasted text). Demo ships with a sample: `samples/sample-contract.md`.
2. **Review** — AI extracts commercial terms into a fixed schema; every field shows the exact clause quote it came from and a confidence. Maya edits/approves. (AI extracts only — never computes money.) [KB §5]
3. **Compile** — deterministic code turns approved terms into Stripe objects: meter + metered overage price, flat-fee prices, a **subscription schedule** (one phase per ramp step, `proration_behavior=none`), and a **credit grant** for the prepaid commit. Each object carries `contract_id` + `clause_ref` metadata. [KB §3.1–3.3]
4. **Owl Check** — AI proposes edge-case scenarios for *this* contract; each runs on a fresh **test clock** for the contract term. A deterministic **expected-invoice calculator** (from the approved terms only) predicts every invoice; Owlditor compares with the invoices Stripe actually produced. [KB §3.4, §4]
5. **Go live** — the "Stamp & activate" button stays locked until (a) all scenarios pass and (b) Maya's Owlditor plan is paid via **Checkout**. The webhook (`invoice.paid` / `checkout.session.completed`) unlocks it → the stamp lands → billing is live. [KB §3.7–3.8]
Bonus view: **Dan's invoice** — upcoming invoice via `create_preview`, each line links to its clause; "Flag this line" issues a **credit note** on a finalized invoice. [KB §3.5–3.6]

## 5. Stripe products in the demo (judges want 2+ working together)
| # | Product | Used for |
|---|---|---|
| 1 | Billing Meters + metered price | Contract overage; Owlditor's own "contracts audited" fee |
| 2 | Subscription Schedules | Ramp phases from the contract |
| 3 | Billing credits (credit grants) | Prepaid usage commit |
| 4 | Test clocks | The Owl Check crash tests |
| 5 | Invoice preview (`create_preview`) | Expected-vs-actual + Dan's view |
| 6 | Checkout (subscription mode) + webhooks | Owlditor charging Maya; webhook unlocks the gate |
| 7 | Credit notes | "Flag this line" (SHOULD) |

## 6. Scope — MUST / SHOULD / CUT (Rule 3 in AGENTS.md)
**MUST (demo fails without these)**
- M1 Load sample contract (and accept a pasted/uploaded one).
- M2 AI extraction → schema with clause quote per field → editable review → Approve.
- M3 Compile approved terms into Stripe sandbox objects; show the list of created objects with dashboard links.
- M4 Owl Check: ≥3 scenarios (target 6) on test clocks; per-invoice expected vs actual; pass/fail per scenario; overall verdict.
- M5 Seeded-bug demo: a visible toggle "Introduce a typo" (e.g. overage $2.50 instead of $2.00 per 1k) → Owl Check catches it and shows clause, expected, actual.
- M6 Owlditor's own billing: Checkout (test card 4242) → webhook → plan active; each Owl Check run sends a meter event "contract_audited".
- M7 Gate: "Stamp & activate" disabled until M4 all-pass AND M6 paid; on click → stamp animation → contract status `live`.
- M8 Runs end-to-end on Abhishek's laptop from a clean start (`README` run steps), D8. Code stays Workers-compatible (fetch-based Stripe client, Node-only code behind the DB adapter) so D5 deploy can follow later.

- M9 **Connect Stripe** with a restricted key: validate it with a real API call, show account name/ID and mode (sandbox/live), store it encrypted, never return it to the browser, allow Disconnect. All compile/Owl Check calls use this workspace's key. [KB §8]
- M10 **Modular database** (D7): one repository interface; drivers `postgres` (local dev default) and `sqlite` (file locally / D1 when deployed on Workers). [KB §7]

**SHOULD (only after every MUST works end-to-end and is deployed)**
- S1 Dan's invoice view with clause chips (create_preview).
- S2 "Flag this line" → credit note on a finalized simulated invoice.
- S3 AI root-cause sentence on a failed scenario ("Overage price is 2.50; clause 4.2 says 2.00 per 1,000 calls").
- S4 Recorded "fast replay" of a full run (fallback if the live run is slow on stage).
- S5 "Install the Owlditor Stripe App" (OAuth External-test link, T9) as a second connect option.

**CUT (say "roadmap" in the pitch)**
- Stripe App Marketplace listing (needs review). OAuth install via External-test link is SHOULD S5.
- User login/teams: a workspace is an anonymous signed cookie for the demo.
- Metronome contracts as compile target (Stripe's recommended platform for commits/ramps) [KB §3.1].
- Login/teams, multi-currency, tax, DOCX, amendments/renewals.

## 7. Acceptance criteria (002 tests these; 001 reviews)
- AC1 Sample contract → all 8 schema fields filled; each has a non-empty clause quote found verbatim in the source text.
- AC2 Compile creates: 1 meter, ≥2 flat prices + 1 metered price, 1 schedule with phases matching the ramp, 1 credit grant with the commit amount; every object has `contract_id` metadata.
- AC3 Owl Check on the correct contract → all scenarios PASS; with the typo toggle → ≥1 scenario FAIL showing clause, expected, actual.
- AC4 Expected amounts come only from `calc/expected.ts` (pure function of approved terms + scenario usage). No LLM call in that path.
- AC5 Paying with 4242 in Checkout flips plan to `active` within 10 s of the webhook; gate unlocks without page reload (poll or SSE).
- AC6 Every Stripe call uses the pinned API version (KB §2) and handles test-clock filtering (KB §3.4).
- AC7 Two workspaces with two different connected sandboxes never see each other's contracts or Stripe objects; the stored key is encrypted (inspect the DB row) and the API never returns it.
- AC8 The same code runs with `DB_DRIVER=postgres` locally and with the SQLite/D1 driver on the deployed Worker; switching needs only env/config changes.

## 7b. Data model (tenancy)
```
workspace (anonymous cookie)   ─┬─ owlditor_plan  (our platform customer id, subscription id, status)
                                ├─ stripe_connection (account id, mode, auth: rk|oauth, secret_enc, last4, created_at)
                                └─ contract ─┬─ terms (json, approved_at)
                                             ├─ compiled_objects (stripe ids + clause_ref)
                                             └─ run ── scenario (clock id, customer id, usage[], expected[], actual[], status)
```

## 8. Demo script (≤3 min, presenter = Abhishek)
1. (0:00) Hook: "42% of SaaS companies bill something different from what they signed. Here's a contract we're about to get wrong."
2. (0:15) "Connect your Stripe": paste the sandbox restricted key → "Connected · Northbeam-demo sandbox". (0:25) Load sample → Review screen: point at one field and its highlighted clause.
3. (0:45) Toggle "Introduce a typo" (the overage price) → Compile → Owl Check runs: months tick by.
4. (1:30) **Hoot!** Scenario "Commit burn-through" fails: clause 4.2 says $2.00, Stripe would bill $2.50 → Owlditor shows the exact invoice and dollar difference.
5. (1:50) Fix → re-run → all green. Gate still locked: "Owlditor itself runs on Stripe" → Checkout with 4242 → webhook → unlocked.
6. (2:30) **Peak:** click "Stamp & activate" → the owl stamps "Audited" → billing live. Flip to Dan's invoice: each line → its clause.
7. (2:50) Close: "No clause, no charge. $299/month + $15 per contract."

## 9. Risks (owner → mitigation)
- R1 (002) Meter events may not work on test clocks [KB §3.4] → run **T1 first**; fallback A in KB §9.
- R2 (002) Live run too slow on stage → run scenarios on separate clocks in parallel; keep S4 replay ready.
- R3 (001/002) LLM extraction error → human review is a real step, not decoration; sample contract tuned for clean extraction.
- R4 (Abhishek) Venue Wi-Fi → laptop needs internet for Stripe + Anthropic APIs; keep a phone hotspot ready.
- R5 (Abhishek) The brief asks for a link to a live, deployed product the judges can open (KB §0). Running locally may cost points. Cheapest fix without deploying: a Cloudflare Quick Tunnel, `cloudflared tunnel --url http://localhost:3000`, gives a temporary public trycloudflare.com URL with no account and no uptime guarantee (KB §7). Decide before submission.
