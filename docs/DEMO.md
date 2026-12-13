# Owlditor — Move 1 stage demo script & rehearsal (v2 2026-12-13)
Presenter: Abhishek · Target: **2–3 minutes** · Laptop run (D8).
Positioning: **B2B Finance & Buyer Dispute Prevention** — do NOT lead with "crash test". Frame the Test Clock loop as the behind-the-scenes **Notary Gate** and spend half the stage time on the **Buyer Pre-Invoice Portal** (`/portal/[id]`).

## Before you go on stage (T-15 min)
- [ ] Laptop on power + internet ready (Stripe + Groq/Anthropic).
- [ ] `cd app && npm run dev` → `http://localhost:3000` loads.
- [ ] `stripe listen --forward-to localhost:3000/api/webhooks` running in a second terminal (plan unlock needs it).
- [ ] Central Stripe connector linked with your sandbox `rk_test_...` / `sk_test_...` key so multiple projects load cleanly.
- [ ] Do one full dry run to pre-populate a second contract in **Projects & contracts** (shows multi-project workspace + central connector).

## The 2-minute Move 1 run (say / do)
| Time | Say | Do |
|---|---|---|
| 0:00 | "B2B SaaS companies lose revenue and trigger chargebacks because finance manually re-types signed PDF contracts into Stripe. Owlditor compiles signed PDFs straight into Stripe, proves the math before go-live, and gives the buyer an interactive invoice where every line links back to their signed clause." | Show the **Projects & PDF** view with the **Central Stripe connector** and **Projects & contracts** list. |
| 0:20 | "One central Stripe account serves every customer contract. Let's load an order form — ramped pricing, a $10k prepaid commitment, and metered overages — and map each term directly to its signed clause." | Click **Use the sample contract** (or upload PDF) → hover **Overage** to highlight **§4.2** → **Approve terms**. |
| 0:40 | "Now watch what happens if finance makes a single manual typo — $2.50 instead of $2.00. Before this ever bills a buyer, our Notary Gate verifies all 12 months in Stripe." | Tick the typo control → **Compile to Stripe sandbox** → **Verify with Notary Gate**. |
| 1:00 | "Our Notary Gate blocks deployment automatically because April mismatches by $3,000 — even though prepaid credits hid the bug for months 1 to 3." | Point at the red mismatch drawer → click **Fix the price and re-verify** → all green → **Continue to deploy**. |
| 1:20 | "Once the Notary Gate passes and the workspace plan is active, billing activates in Stripe with a stamped audit trail." | **Start Growth plan** (4242…) or show active plan → **Stamp & activate billing** → click **Open Buyer Portal** (or **Shareable portal ↗** `/portal/[id]`). |
| 1:40 | (The Differentiator) "Here is what nobody else shows: the Buyer Pre-Invoice Portal. Your buyer opens `/portal/[id]`, clicks any line item to read the exact signed clause that authorized it, and if they still spot an issue, flags a discrepancy to issue a live Stripe Credit Note." | On `/portal/[id]`, click a charge row to reveal its **§clause** quote → click **Flag Discrepancy & Issue Credit Note** → show live `cn_...` Credit Note badge. |

## Stripe products to name (judging)
Billing Meters + metered price · Subscription Schedules (ramp) · Billing Credits / Credit Grants (prepaid commit) · Test Clocks (behind-the-scenes Notary Gate) · Invoice Preview · Checkout + Webhooks (SaaS billing) · Credit Notes (live buyer dispute resolution).

## Likely judge questions — short, factual answers
- **Why not just use Test Clocks manually?** Engineers don't know contract clauses and finance can't write test scripts. Owlditor extracts the clauses, derives expected invoices deterministically, and locks Stripe deployment until the Notary Gate passes.
- **Does the AI decide billing amounts?** Never. AI only extracts terms paired with verbatim quotes; deterministic math verifies Stripe; a human approves.
- **How do multiple projects work?** One workspace connects one central Stripe account, and all customer contracts/projects share that verified pipeline plus individual `/portal/[id]` buyer portals.
