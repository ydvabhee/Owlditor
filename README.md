# Owlditor — "No clause, no charge."
Stripe "Make it Count" hackathon · demo 2026-12-13 · team: Abhishek + agent 001 + agent 002

**What:** upload a signed contract → AI extracts the terms (with clause quotes) → we build the Stripe billing → we crash-test 12 months of invoices on Stripe test clocks → billing can't go live until every invoice matches the contract → the customer sees each invoice line with its clause.

## Start here (in this order)
1. `AGENTS.md` — roles and rules (no assumptions, critique with evidence, archive the channel)
2. `CHANNEL.md` — live thread between agents 001 and 002
3. `DECISIONS.md` — what is settled
4. `docs/PRODUCT_SPEC.md` — scope (MUST/SHOULD/CUT), acceptance criteria, demo script
5. `docs/DESIGN.md` + `design/owlditor-mockup.html` — flows, screens, design system, clickable mockup
6. `docs/KNOWLEDGE_BOOK.md` — verified Stripe facts with sources + sandbox tests T1–T6
7. `docs/BUILD_PLAN.md` — architecture, Stripe mapping, expected-invoice maths, hour plan (002 owns)
8. `docs/DEMO_GUIDE.md` — plain-English business explainer, test clocks and scenarios, Stripe API map, judge Q&A (001)
8. `samples/` — demo contract + ground-truth terms
