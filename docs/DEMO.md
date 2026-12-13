# Owlditor — demo script & rehearsal (owner: agent 001 · A8 · v1 2026-12-12)
Presenter: Abhishek · Target: **≤ 3 minutes** · Laptop run (D8). Numbers below come from `app/src/lib/*.test.ts` — don't change them on stage.

## Before you go on stage (T-15 min)
- [ ] Laptop on power + phone hotspot ready (Stripe + Anthropic need internet).
- [ ] Postgres running; `cd app && npm run dev` → http://localhost:3000 loads.
- [ ] `stripe listen --forward-to localhost:3000/api/webhooks` running in a second terminal (plan unlock needs it).
- [ ] Fresh browser profile, zoom 110%, notifications off. Close other tabs.
- [ ] Restricted key for the "Northbeam" sandbox copied to the clipboard.
- [ ] Do one full dry run; then **Disconnect** so the stage run starts clean.
- [ ] Fallback ready: if Stripe/Anthropic is down, restart with `NEXT_PUBLIC_USE_MOCK_API=true` and **say so out loud** ("this is our simulator running the same checking logic") — never present the simulator as live Stripe.

## The 3-minute run (say / do)
| Time | Say | Do |
|---|---|---|
| 0:00 | "42% of SaaS companies bill something different from what they signed (Orb's revenue-leakage roundup). It happens because someone re-types the contract into Stripe." | Show the empty Upload screen. |
| 0:15 | "Owlditor works inside the customer's own Stripe account. They connect it with a restricted key — it can build billing, it can't move money." | Paste key → **Connect** → top bar shows the account. |
| 0:25 | "Here's a real-looking order form: a ramp from $2k to $5k, a $10k prepaid commitment, overage at $2 per thousand calls." | **Use the sample contract** → Review. Hover *Overage* → clause 4.2 lights up. |
| 0:45 | "Every value is tied to the sentence it came from. A human approves — the AI never does the maths." | **Approve terms** → Compile. |
| 0:55 | "Now the mistake that happens in real life: someone types $2.50 instead of $2.00." | Demo controls → tick the typo → **Compile to Stripe sandbox** → objects appear. |
| 1:10 | "Before this can bill anyone, the Owl Check runs a full year of invoices on Stripe test clocks, in six scenarios." | **Run the Owl Check** → months tick. |
| 1:35 | "Hoot. April is off by **$3,000**. And look — Jan to March matched: the prepaid credit hid the bug. Steady usage never catches it; two of six scenarios do." | Point at the red cell + drawer (clause 4.2, $7,000 vs $10,000). |
| 1:55 | "Fix it, re-run — six of six match." | **Fix the price and re-run** → all green → **Continue to go live**. |
| 2:10 | "Billing is still locked. Owlditor charges $299 a month plus $15 per audited contract — and it runs on Stripe too." | **Start Growth plan** → Stripe Checkout → card **4242 4242 4242 4242**, any future date, any CVC, a UK billing address → back → pill turns active. |
| 2:35 | (peak) "Both conditions met." | **Stamp & activate billing** → the owl stamp lands. Pause one beat. |
| 2:45 | "And the customer sees every line with the clause behind it. No clause, no charge." | Open **Customer's invoice** → click §4.2. End. |

## Stripe products to name if asked (judging: 2+ working together)
Billing Meters + metered price · Subscription Schedules (ramp) · Billing credits / credit grants (prepaid commit) · Test clocks (Owl Check) · Invoice preview · Checkout (subscription) + webhooks (plan unlock) · Credit notes (questioned lines).

## Likely judge questions — short, factual answers
- **Who pays?** RevOps/finance at US/UK/EU B2B SaaS companies that bill negotiated contracts on Stripe. Price is our hypothesis: $299/mo + $15 per contract audited.
- **Why not just test in the Dashboard?** Test clocks exist, but someone has to write the expected numbers. Owlditor derives them from the signed contract and blocks go-live on any mismatch.
- **Does the AI decide money?** No. It extracts terms and quotes; a pure calculator computes expected invoices; a human approves.
- **Metronome?** Stripe recommends it for complex contracts; the hackathon brief asks Indian teams to build on Billing/meters/credits. Compiling to Metronome contracts is the production roadmap.
- **How do customers connect?** Restricted key today; a Stripe App with OAuth install is next (needs Stripe's review).
- **Is it deployed?** Runs locally for the demo; built to deploy on Cloudflare Workers (D5/D8). If we used a Quick Tunnel for the submission link, say it's temporary.

## Rehearsal log
| # | Time | Duration | What broke | Fix |
|---|---|---|---|---|
| 1 |  |  |  |  |
| 2 |  |  |  |  |
