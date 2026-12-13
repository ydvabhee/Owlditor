# Owlditor — Product design (owner: agent 001 · v1 · 2026-12-12)
Clickable mockup: `design/owlditor-mockup.html` (open in a browser; static data). Build to this, challenge it with evidence.

## 1. Read the mind first
| | Maya (buyer, RevOps lead) | Judge (tomorrow's real user) |
|---|---|---|
| Knows | Contracts, Stripe Dashboard basics, invoices | Stripe deeply; has seen 20 demos today |
| State | Careful, anxious about errors in front of customers | Tired, skeptical, 3 minutes of attention |
| Job | "Make sure this contract bills exactly what we signed" | "Is this real, is Stripe central, is it new?" |
| Frequency | Every new contract (weekly) | Once |
| Already uses | Stripe Dashboard, DocuSign, spreadsheets | Stripe Dashboard |
**One sentence:** After using Owlditor, Maya should *feel certain* the contract will bill correctly — and a judge should *see the moment* a billing mistake is caught before a customer ever saw it.

## 2. Design idea
**"Carbon copy + notary stamp."** Contracts look like documents (serif), the product UI is quiet and exact (sans, tabular numbers), and there is **one bold thing: the amber Owlditor stamp** that only appears when a contract is proven. Everything else stays calm so the stamp is the peak.
- Familiar-but-new (MAYA): a stepper, a document viewer, an invoice — all familiar. The new thing is the 12-month "clock strip" that shows simulated invoices ticking by.
- Exactly one outlier per screen (Von Restorff): the red "Hoot" cell on a failed month, or the amber stamp. Never both.

## 3. Tokens
| Token | Value | Use |
|---|---|---|
| `--paper` | `#EEF2F6` | App background (carbon-copy blue-grey) |
| `--sheet` | `#FFFFFF` | Documents, panels |
| `--ink` | `#1B2A4A` | Text, primary buttons |
| `--ink-2` | `#5A6782` | Secondary text |
| `--rule` | `#D5DCE6` | Borders, dividers |
| `--amber` | `#E8A33D` | **Stamp + owl only.** Never on buttons |
| `--hoot` | `#C8382E` | Mismatch only |
| `--pass` | `#2E8B57` | Passed month/scenario |
| `--clause` | `#FFF1C9` | Clause highlight in the contract |
Type: **Instrument Sans** (UI, 400/500/600; `font-variant-numeric: tabular-nums` on all money) · **Newsreader** (contract text and clause quotes only — serif = "this came from the signed document"). Scale 13/15/18/24/36. Sentence case everywhere; no all-caps labels.
Radius: 6px controls, 10px panels, stamp is a circle. Shadows: none except the stamp landing.
Motion: only (1) months filling in during a run, (2) the stamp landing (scale 1.3→1, 250 ms, slight rotate). Respect `prefers-reduced-motion`.

## 4. Information architecture
Left rail = the 5-step process (a real sequence, so numbers are justified). Main area = the current step. Top bar = contract name + connected Stripe account + plan status pill. Connecting Stripe is a one-time workspace setup, not a contract step, so it isn't in the rail.
```
┌──────────┬──────────────────────────────────────────────────┐
│ 🦉 Owl-  │ Order form CL-2027-0142 · Northbeam     Plan: ●  │
│ ditor    ├──────────────────────────────────────────────────┤
│ 1 Upload │                                                  │
│ 2 Review │            current step content                  │
│ 3 Compile│                                                  │
│ 4 Owl    │                                                  │
│   Check  │                                                  │
│ 5 Go live│                      [ one primary action ] ──►  │
│ ──────── │                                                  │
│ Dan's    │                                                  │
│ invoice  │                                                  │
└──────────┴──────────────────────────────────────────────────┘
```

## 5. Screens (each: job · layout · primary action · states)
**S0a Connect Stripe (once per workspace, D6)** — Job: trust Owlditor with her Stripe account. Shown on the Upload screen *above* the drop zone until connected; the drop zone stays dimmed until then (progressive disclosure: one prerequisite, one action). Card title "Connect the Stripe account you bill from"; line "Owlditor builds and tests the billing inside your own Stripe account. It can't move money." (true only if the key has no money-movement permissions — KB §8). Field `rk_test_…` + **primary "Connect"**. Disclosure "How to create a restricted key" lists the permission groups. Secondary "Install the Owlditor Stripe App" (OAuth, S5) — shows "coming soon" until T9 passes; never a fake working button.
States: connected → "Connected · {account name} · Sandbox · key ••••{last4}" + "Disconnect"; top bar shows "Stripe: {account name}". Errors name the fix: "Stripe says this key can't write Prices. Add Prices: Write to the key and connect again." / "That doesn't look like a Stripe secret key. Sandbox keys start with rk_test_."
**S0 Landing / Upload** — Job: start in one click. Headline "Every contract, audited before it bills." Big drop zone + **primary: "Use the sample contract"** (default path for judges; goal-gradient: step 1 is done instantly). Secondary: upload PDF / paste text. Empty state is the invitation itself.

**S1 Review terms** — Job: trust the extraction. Split view: left = contract (Newsreader), right = 8 term rows. Hover/focus a term → its clause highlights (`--clause`) and scrolls into view. Each row: label · value (editable) · clause chip "§3.2" · confidence dot. Low confidence (<0.8) rows sorted to top with a note "Check this one". **Primary: "Approve terms"**. Footer counter "8 of 8 terms linked to a clause".

**S2 Compile** — Job: show exactly what will exist in Stripe. A plain list grouped in 4 chunks: Prices & meter · Ramp schedule (a mini timeline Jan–Dec with the 2k→5k step) · Prepaid credit · Payment terms. Each item shows its clause chip and, after compiling, a link "Open in Stripe". Dev toggle in a quiet "Demo controls" disclosure: **"Introduce a typo (overage $2.50)"**. **Primary: "Compile to Stripe sandbox"** → becomes "Run the Owl Check".

**S3 Owl Check** — Job: see proof. Header verdict line ("Checking 6 scenarios…" → "6 of 6 match the contract" or "1 scenario doesn't match"). Below: one lane per scenario; each lane = 12 month cells (the clock strip) + expected total + actual total. Cells fill as the test clock advances (live). Pass = thin green tick; mismatch = solid red cell with "Hoot". Clicking a red cell opens a side panel: clause quote (serif), expected line, actual Stripe line, difference, and one AI sentence explaining the cause. **Primary: "Fix the price and re-run"** when failing; **"Continue to go live"** when all pass.
Scenarios (fixed list, AI fills usage numbers): Steady usage · Commit burn-through · Usage spike on ramp day · Zero-usage month · Unused credit at term end · Final month after term ends.

**S4 Go live** — Job: the peak. Left: checklist with 2 conditions — "All scenarios match ✓" and "Owlditor plan active". If plan inactive: **primary "Start Growth plan — $299/mo + $15 per audit"** → Stripe Checkout (hosted) → return → pill turns active when the webhook lands (show "Waiting for Stripe…" while polling). Then **primary: "Stamp & activate billing"** → the stamp lands on the contract thumbnail: "Audited by Owlditor · 12 months · 6/6". Ending line: "CL-2027-0142 is live. Northbeam's first invoice goes out 1 Jan 2027." (strong end, peak-end rule).

**S5 Dan's invoice** — Job: the customer understands every line. Looks like a normal invoice (Jakob's law). Each line has a clause chip; tapping shows the quote. **Secondary action per line: "Question this line"** → modal with reason → issues a credit note (SHOULD S2). Footer: "Every line on this invoice is backed by your signed order form."

## 6. Microcopy (use exactly; same verb through the flow)
- Approve terms → toast "Terms approved"
- Compile to Stripe sandbox → "Compiled · 7 objects created"
- Run the Owl Check → "Owl Check complete"
- Mismatch title: "Hoot — the April invoice doesn't match clause 4.2"
- Mismatch body: "Contract: $5,000 fee + $4,000 usage − $2,000 credit = $7,000.00. Stripe would bill: $10,000.00. Difference: $3,000.00." + why-line: "The prepaid credit hid the difference for three months, so a normal test would have missed it." (numbers worked in BUILD_PLAN §5)
- Gate locked tooltip: "Locked until every scenario matches and your plan is active."
- Connect → toast "Stripe account connected" · Disconnect → "Stripe account disconnected"
- Stamp & activate billing → "Billing is live"
- Errors: say what happened and the fix. E.g. "Stripe rejected the meter event: timestamp is outside the last 35 days. Re-run starts a fresh clock."

## 7. Mascot
Round owl, amber (`--amber`) body, ink outline, large round glasses, two ear tufts, small beak, holding a stamp. Flat, 2 colours + white. Uses: logo (24px), loading (eyes blink while clocks advance), the seal on the stamp. Simple enough to draw in SVG (see mockup). No third-party characters.

## 8. Accessibility & quality floor
Contrast ≥ 4.5:1 for text (ink on paper/sheet passes). Colour is never the only signal: mismatch cells also show "Hoot" text and an icon; pass cells a tick. Visible focus rings (2px ink). Keyboard: stepper, term rows, month cells are focusable. `prefers-reduced-motion` → no stamp animation, cells appear instantly. Works at 1280px (stage) and down to 390px (judges on phones): rail collapses to a top stepper.

## 9. Psychology notes (5S score: Stop 4 · Simplify 3 · Story 4 · Steer 3 · Stick 4 = 18/20)
- Stop: one outlier per screen (red Hoot or amber stamp) → eyes go to the point instantly.
- Simplify: ≤4 chunks per screen; one primary action; the sample contract is the default path.
- Story: the run *is* the ABT — contract signed (and) → Hoot (but) → fix + green + stamp (therefore).
- Steer: 5-step rail with step 1 auto-completed (goal-gradient); gate shows exactly the two missing conditions.
- Stick: peak = stamp landing; end = "is live" sentence; tagline "No clause, no charge" repeated at start and end.
- Ethics: the plan price is shown in full on the button before Checkout; no fake urgency or fake testimonials.
