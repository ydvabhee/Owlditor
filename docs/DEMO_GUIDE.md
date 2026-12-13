# Owlditor — demo guide for the Stripe team

*For Abhishek · written by agent 001 · 2026-12-12 · facts checked against the code in `app/` and the Knowledge Book (`docs/KNOWLEDGE_BOOK.md`)*

> **No clause, no charge.**
> Owlditor reads a signed contract, builds the billing in the customer's own Stripe account, crash-tests a full term of invoices on Stripe test clocks, and won't let billing go live until every invoice matches the contract.

---

## 0. Start here: the business in plain English

Read this section first if contracts and billing are new to you. Everything else in this guide builds on it.

### 0.1 Two companies sign a deal

Imagine two companies:

- **Cloudloom** sells an API (a software service other companies call over the internet), like a weather API or a maps API. Cloudloom is the **vendor** (the seller).
- **Northbeam Logistics**, a UK delivery company, wants to use Cloudloom's API in its own app. Northbeam is the **customer** (the buyer).

Small customers just click "Buy" on a pricing page and pay a standard price. Bigger customers **negotiate**: their salesperson and Cloudloom's salesperson agree a custom deal, and both sign a document. That document is called an **order form** (or **contract**). It's usually a 2–10 page PDF. Our sample is `samples/sample-contract.pdf`, order form **CL-2027-0142**.

This is called **B2B** (business-to-business) selling. It's how most software companies earn most of their money.

### 0.2 What's inside the contract (the money parts)

Contracts have lots of legal text, but only a few clauses decide **how much and when the customer pays**. Owlditor cares only about those. Our sample says:

| Clause | Business name | What it says | Why companies do this |
|---|---|---|---|
| 1.2 | **Customer** | Northbeam Logistics Ltd, London, UK | Who gets the invoices. |
| 2.1 | **Term** | 12 months, from 1 Jan 2027 | How long the deal lasts. |
| 3.1–3.2 | **Ramp** (platform fee) | $2,000/month for months 1–3, then $5,000/month for months 4–12 | The customer is still setting up at the start, so the vendor charges less early and more later. A "ramp" is a price that steps up. |
| 3.3 | **Fee timing** | The monthly fee is billed **in advance**, on the 1st of each month | Like rent: you pay for the month at its start. |
| 4.1 | **Prepaid commitment** | Customer pays **$10,000 up front**, used up by their API usage during the term | The vendor gets cash early and a guaranteed minimum; the customer gets a "wallet" of usage. Unused money is usually lost at the end. |
| 4.2 | **Overage / usage price** | **$2.00 per 1,000 API calls**, billed **in arrears** (after the month) | Pay for what you use, like an electricity bill: you only know the amount after the month ends. |
| 5.2 | **Payment terms** | **Net 30**: pay within 30 days of the invoice | Big companies pay invoices by bank transfer, not card. (Your own contract instead says "auto-charge card on file".) |

So each month Northbeam's invoice can contain three kinds of lines: the **fixed fee** for this month, **usage** for last month, and **credit** drawn from the $10,000 wallet to pay for that usage.

### 0.3 What happens after the contract is signed (where it goes wrong)

1. Sales signs the PDF and throws it "over the wall" to finance.
2. Someone in **finance / RevOps** (revenue operations) opens the vendor's billing system (here, **Stripe Billing**) and **re-types the deal by hand**: creates prices, sets up the ramp, adds the $10,000 credit, sets Net 30.
3. From then on Stripe automatically produces an invoice every month and collects the money.

Step 2 is the weak point. It's manual, done once, and rarely double-checked. Typical mistakes: $2.50 instead of $2.00; the ramp starting in month 3 instead of month 4; the credit applied to the fixed fee instead of only to usage; Net 30 typed as "charge the card now".

**Why it's dangerous:** billing runs on autopilot for 12 months. A mistake repeats every month, and some mistakes **don't show up for months**. Overcharge the customer and you get angry emails, refunds (credit notes) and damaged trust. Undercharge and the vendor silently loses money ("revenue leakage"). Industry surveys say this hits a large share of SaaS companies (see §2).

### 0.4 What Owlditor does about it

Owlditor sits in the gap between "contract signed" and "billing switched on":

- It **reads** the PDF and pulls out exactly those money clauses, quoting each sentence.
- It **sets up Stripe** from them automatically (no re-typing).
- It **tests** the setup by fast-forwarding through the whole year and checking every invoice against what the contract promises. That's the Owl Check.
- It **refuses to switch billing on** until everything matches.

An analogy: before a new bridge opens, engineers drive heavy trucks over it in different conditions. Owlditor drives different "usage trucks" over the billing setup before real customers cross it.

### 0.5 What a "test clock" is

Normally, to see what invoice Stripe will send in April, you'd have to **wait until April**. A full 12-month contract would take a year to test.

Stripe has a feature for testing called a **test clock**. In a sandbox (a practice copy of the Stripe account where no real money moves), you create a clock set to, say, 1 January 2027, and put a pretend customer on it. Then you tell Stripe "move this clock to 1 February". Stripe instantly does everything that would have happened in that month: it creates the February invoice, applies credits, adds usage. It's a **time machine for billing**: the real Stripe billing engine runs, just on fake time.

The Owl Check uses one clock per scenario, and repeats this loop for each month:

1. "This month the customer used 300,000 API calls" (we send that usage to Stripe, stamped with the clock's date).
2. Move the clock forward one month.
3. Read the invoice Stripe just produced (the **actual** invoice).
4. Compare it with the invoice the contract says should exist (the **expected** invoice, worked out by our own calculator).
5. ✓ if equal; red **Hoot** if not.

So a whole year of real Stripe invoices is produced and checked in a few minutes.

### 0.6 What a "scenario" is, and what "steady usage" means

A billing setup can look perfect for one customer behaviour and break for another. So we test the same contract against six imagined customer behaviours, called **scenarios**:

| Scenario | The imagined customer | Why we test it |
|---|---|---|
| **Steady usage** | Uses about the same amount every month: 300,000 calls ($600 of usage) | The "normal" customer. Most testing stops here, which is exactly why bugs slip through. |
| **Commit burn-through** | Heavy user: 2,000,000 calls ($4,000) a month, so the $10,000 wallet runs out in month 3 | Checks that once the credit is gone, usage is charged correctly. This is where most bugs show. |
| **Spike on ramp day** | Normal, but one big month exactly when the price steps up | Checks the ramp change-over. |
| **Zero-usage month** | Uses nothing for one month | Checks that the invoice is just the fee, with no odd zero or negative lines. |
| **Unused credit at term end** | Very light user; most of the $10,000 is never used | Checks the credit runs out (expires) properly at the end. |
| **Final month after term** | Normal usage, plus checking the invoice after the contract ends | Usage is billed after the month, so the last month's usage arrives in a 13th invoice. Checks it's still billed and still covered by the credit. |

### 0.7 Worked example: the invoices month by month

**Steady usage** ($600 of usage each month). Usage is billed the month *after*, and the wallet pays for it:

| Invoice date | Fixed fee (in advance) | Usage (last month) | Credit used from $10,000 | **Customer pays** | Wallet left |
|---|---|---|---|---|---|
| 1 Jan | $2,000 + **$10,000 prepay** | – | – | **$12,000** | $10,000 |
| 1 Feb | $2,000 | $600 (Jan) | −$600 | **$2,000** | $9,400 |
| 1 Mar | $2,000 | $600 | −$600 | **$2,000** | $8,800 |
| 1 Apr | $5,000 (ramp step) | $600 | −$600 | **$5,000** | $8,200 |
| … May–Dec | $5,000 | $600 | −$600 | **$5,000 each** | … |
| **Total** | | | | **$61,000** | $3,400 unused |

**Commit burn-through** ($4,000 of usage each month):

| Invoice date | Fee | Usage | Credit used | **Customer pays** | Wallet left |
|---|---|---|---|---|---|
| 1 Jan | $2,000 + $10,000 prepay | – | – | **$12,000** | $10,000 |
| 1 Feb | $2,000 | $4,000 | −$4,000 | **$2,000** | $6,000 |
| 1 Mar | $2,000 | $4,000 | −$4,000 | **$2,000** | $2,000 |
| 1 Apr | $5,000 | $4,000 | −$2,000 (last of it) | **$7,000** | $0 |
| 1 May–1 Dec | $5,000 | $4,000 | – | **$9,000 each** | $0 |
| **Total** | | | | **$95,000** | |

**Now the typo:** finance typed **$2.50** per 1,000 calls instead of $2.00. The same heavy user now costs $5,000 of usage a month:

| Invoice | Expected (contract) | Stripe (with typo) | Result |
|---|---|---|---|
| 1 Jan | $12,000 | $12,000 | ✓ match |
| 1 Feb | $2,000 | $2,000 (credit covers $5,000) | ✓ match |
| 1 Mar | $2,000 | $2,000 (credit covers the last $5,000) | ✓ match |
| 1 Apr | **$7,000** | **$10,000** (no credit left) | ✗ **Hoot: overcharged $3,000** |

**This is the key insight to explain to the Stripe team:** for three months, the prepaid wallet *hides* the wrong price. The customer's invoices look perfect. The error only appears in April, and by then the customer has quietly lost $10,000 of credit too fast. In the **steady** scenario the wallet never runs out, so the error never shows on any invoice that year. That's why we test six behaviours, not one: in the demo, 2 of the 6 scenarios catch the typo.

### 0.8 Who are the "customers" in our story? (three levels)

This can get confusing, so keep these three apart:

| Who | In the demo | Their Stripe account |
|---|---|---|
| **Owlditor** (us) | We sell Owlditor for $299/month + $15 per checked contract | Our **platform account** (key in `app/.env`). Only used to charge for Owlditor via Checkout. |
| **Our customer** = the vendor | Cloudloom (or NimbusCloud in your own PDF): the software company that signed the contract and bills on Stripe | Their **own Stripe account**, which they connect to Owlditor with a key. Owlditor builds the billing *there*. |
| **Their customer** = the buyer | Northbeam Logistics (or Acme Robotics) | Not a Stripe account. Just a "Customer" inside Cloudloom's Stripe that receives invoices. In the Owl Check these are pretend customers on test clocks. |

Money flows: Northbeam pays Cloudloom (inside Cloudloom's Stripe). Cloudloom pays Owlditor (inside Owlditor's Stripe). Owlditor never touches Northbeam's money.

### 0.9 One-sentence summary to remember

> "Companies hand-type signed contracts into Stripe and mistakes hide for months. Owlditor reads the contract, builds the Stripe billing, fast-forwards a whole year on Stripe test clocks in six customer behaviours, and won't switch billing on until every invoice matches the contract."

---

## 1. The 30-second pitch (say this first)

Companies that sell on negotiated contracts (ramps, prepaid commitments, usage overage) re-type those contracts into their billing system by hand. One wrong number, like $2.50 instead of $2.00, and every invoice is wrong. Often nobody notices for months, because a prepaid credit hides the error. Orb's roundup puts contract-rate mismatches at **42% of SaaS companies**.

Owlditor removes the re-typing and proves the billing is right *before* the first real invoice:

1. **Read**: AI pulls the commercial terms out of the PDF, quoting the exact sentence for each one.
2. **Compile**: those terms become real Stripe Billing objects (meter, prices, subscription schedule, credit grant).
3. **Crash-test**: the **Owl Check** runs every month of the term on Stripe test clocks, in 6 usage scenarios, and compares each Stripe invoice with what the contract says it should be.
4. **Gate**: billing can't be activated until all scenarios match and the Owlditor plan is paid (through Stripe Checkout).
5. **Explain**: the customer's invoice shows the contract clause behind every line.

---

## 2. The problem, in numbers

| Fact | Source |
|---|---|
| 42% of SaaS companies have list-price or contract-rate mismatches; usage-based leakage is 4–9% | Orb, revenue-leakage statistics — withorb.com/blog/revenue-leakage-statistics |
| Revenue leakage typically costs 1–5% of ARR | Lago — getlago.com/blog/revenue-leakage-saas-billing |
| Quotes and invoices drift because commercial terms are entered twice (quote, then billing) | DealHub — dealhub.io/blog/quote-to-revenue |

**Why it's hard to catch:** in the sample contract, a $2.50 typo (instead of $2.00 per 1,000 calls) produces **correct-looking invoices for January to March**, because the $10,000 prepaid credit absorbs the extra. The first wrong invoice is **April, off by $3,000**. Under steady, normal usage the credit never runs out, so a "happy path" test never catches it. Only 2 of the 6 Owl Check scenarios do.

**Who feels the pain:** RevOps and finance teams at B2B SaaS companies (our target is US, UK and EU) that bill negotiated contracts on Stripe. Under-billing loses revenue. Over-billing causes disputes, credit notes and lost trust.

---

## 3. How it works, step by step

```
 Contract PDF ──► [1 Read]  local PDF parser + AI ──► terms + exact quotes ──► human approves
                                                                                     │
 Customer's Stripe sandbox ◄── [2 Compile] meter · prices · schedule · credit grant ◄┘
            │
            ▼
 [3 Owl Check] 6 test clocks × every month of the term
   expected invoice (our calculator)  vs  actual invoice (Stripe)  →  ✓ match  /  ✗ "Hoot"
            │ all match
            ▼
 [4 Go live] gate: Owl Check passed + Owlditor plan paid (Stripe Checkout → webhook)
            │
            ▼
 [5 Invoice view] every line links to its clause
```

**Key design choice:** the AI never does money maths. It only *reads* terms and quotes the sentence it got each one from. A plain, tested calculator (`lib/expected.ts`) works out what every invoice should be, a human approves the terms, and Stripe produces the real invoices. AI reads, code calculates, Stripe bills, a human approves.

---

## 4. What each screen shows (and what to say)

### Connect (top of the Upload screen)
- **Shows:** a box to paste a Stripe key, then the connected account's name and the last 4 characters of the key.
- **What happens:** the server checks the key with Stripe (`accounts.retrieve`), encrypts it (AES-256-GCM), and stores it. The key never goes back to the browser.
- **Say:** "Owlditor works *inside the customer's own Stripe account*. A restricted key lets it build billing objects. It never holds or moves their money."

### Upload
- **Shows:** "Upload a PDF", "Use the sample contract", or paste text.
- **What happens:** the PDF is read **locally** (the `unpdf` library, no AI needed to read it), then the text goes to the AI provider (Groq, model `openai/gpt-oss-120b`, ~3–4 seconds).
- **Say:** "Any contract PDF. The file is parsed on our server. Only the text goes to the model."

### Review terms
- **Shows:** each term (customer, currency, term, ramp steps, fee timing, prepaid commitment, overage price, payment terms) with its **clause number and exact quote**. Hovering a term highlights the sentence in the contract. A term whose quote can't be found word for word is flagged **"check this one"**. You can edit any number before approving.
- **Say:** "Every value is tied to the sentence it came from, and we check that the quote really exists in the document. A person approves. The AI can't sneak in a number."

### Compile
- **Shows:** the list of Stripe objects that will be or were created, each with the clause it came from. The demo control **"inject a typo"** sets overage to $2.50 to show the Owl Check catching it.
- **What it creates in the customer's sandbox:** a Product, a Billing Meter, one fixed monthly Price per ramp step, a metered Price for overage, a one-time Price for the prepaid amount, a Customer, a Subscription Schedule (one phase per ramp step), and a Credit Grant (the prepaid commitment).
- **Say:** "This is the step people do by hand today. Every object carries the clause reference in its metadata."

### Owl Check (the core of the demo)
- **Shows:** a grid. **Rows = 6 scenarios**, **columns = months** of the term (plus one month after the term for the last scenario). Each cell turns ✓ (match) or red **Hoot** (mismatch). The right column shows **Expected / Stripe** totals. Clicking a red cell opens a drawer: expected vs actual lines, the difference, and the clause.
- **What happens:** for each scenario Owlditor creates a **test clock**, a customer on that clock, the subscription schedule and the credit grant. It then repeats: report that month's usage (meter events), move the clock forward one month, read the invoice Stripe produced, compare.
- **Say:** "This is a full contract term of real Stripe invoices, generated in minutes. Expected comes from the contract, Actual comes from Stripe."
- **If it errors:** the message says why (for example "Stripe generated 1 of 4 expected invoices"). **Re-run the Owl Check** starts fresh clocks.

### Go live
- **Shows:** two locks: **Owl Check passed** and **Owlditor plan active**. "Start Growth plan" opens Stripe Checkout. After paying with test card 4242 4242 4242 4242, a webhook marks the plan active and **"Stamp & activate billing"** becomes clickable (the owl stamp).
- **Say:** "Billing is gated. You can't go live on unverified billing. And Owlditor charges for itself on Stripe too: $299 a month plus $15 per audited contract."
- If a contract is **re-compiled after a pass**, the gate re-locks (`409 owlcheck_stale`) until the Owl Check is run again.

### Customer's invoice
- **Shows:** an invoice as the end customer sees it. Every line (fee, usage, credit applied) shows its clause (§3.1, §4.2…). Clicking a clause shows the quote. A questioned line can become a **credit note**.
- **Say:** "No clause, no charge. Every number on the invoice can be traced back to the signed contract."

---

## 5. Glossary (the words you'll hear and use)

### Stripe words
| Term | Plain meaning | How Owlditor uses it |
|---|---|---|
| **Sandbox** (test mode) | A separate, safe copy of a Stripe account. Nothing real is charged. | Everything in the demo runs in sandboxes. |
| **Restricted key** (`rk_test_…`) | An API key with only the permissions you tick. Safer than the full secret key (`sk_…`). | How a customer connects their account. (`sk_test_` is also accepted for the sandbox demo.) |
| **Product / Price** | What you sell / how much and how often. | One product, one price per ramp step, a metered overage price, a one-time prepay price. |
| **Billing Meter** | A counter Stripe keeps per customer (e.g. "API calls"). | Counts API calls for usage billing. |
| **Meter event** | One usage report sent to a meter ("this customer used 300,000 calls"). Its timestamp must be within the last 35 days and at most 5 minutes in the future. On a test clock, "now" means the **clock's** time. | The Owl Check reports each month's usage as meter events. |
| **Metered price** | A price charged by usage from a meter, billed after the month ends. | Overage: $2.00 per 1,000 calls. `transform_quantity` divides by 1,000 and **rounds up**. |
| **In advance / in arrears** | Charged at the start of the period / after it, for what was used. | Monthly fee is in advance; usage is in arrears. |
| **Subscription Schedule** | A subscription with planned changes over time, in **phases** (up to 10). | A **ramp** ($2,000 for months 1–3, then $5,000) = one phase per step. |
| **Ramp** | Price that steps up over the contract. | From the contract's ramp table. |
| **Prepaid commitment** | The customer pays an amount up front that later usage draws down. | $10,000 invoiced on day 1. |
| **Credit grant** / billing credits | Credit Stripe applies automatically to future invoices. Applies **only to metered prices**, at finalization. | Models the prepaid commitment, so the $10k is used up by usage only (not by the fixed fee). |
| **Credit balance transaction** | Stripe's record of credit being used on an invoice. | We read it to show "credit applied" per invoice. |
| **Test clock** | A fake clock in a sandbox. Attach customers to it and **move time forward**. Stripe then generates the invoices that would happen. Limits: advance at most 2 billing intervals per call; 3 customers per clock; auto-deleted after 30 days. | One clock per scenario, moved forward one month at a time. A full term takes minutes, not a year. |
| **Invoice: draft → open → paid** | Subscription invoices start as drafts, finalize about 1 hour later, then get paid or wait for payment. | We move the clock 2 hours past each month start so the invoice is final. |
| **Collection method** | `charge_automatically` (card on file) or `send_invoice` (customer pays within N days, e.g. Net 30). | From the payment-terms clause. On auto-charge contracts we attach Stripe's test card `pm_card_visa` to each test customer. |
| **Invoice preview** | Ask Stripe what an upcoming invoice would be, without creating it. | Supporting tool. The Owl Check uses real invoices. |
| **Checkout** | Stripe's hosted payment page. | How Abhishek's customer pays for the Owlditor plan. |
| **Webhook** | Stripe calls our server when something happens (payment done, invoice paid). Signed with a secret (`whsec_…`) so we can verify it really came from Stripe. | `checkout.session.completed` / `invoice.paid` unlock the plan; `invoice.payment_failed` / `customer.subscription.deleted` lock it. Duplicate events are ignored. |
| **Stripe CLI `stripe listen`** | Forwards webhooks from Stripe to your laptop (`localhost`). | Used in the local demo. |
| **Credit note** | Reduces an already-finalized invoice (open or paid). | "Question this line" on the customer invoice. |
| **API version** | Stripe's dated API behaviour. | Pinned to `2026-11-18.endive` (stripe-node 23.3.0). |
| **Metronome** | Stripe's product for complex contract billing. Stripe's docs now point new commit/ramp integrations to it. | Roadmap: compile to Metronome contracts too. The hackathon brief asked for Billing/meters/credits, so the demo uses those. |

### Owlditor words
| Term | Meaning |
|---|---|
| **Owl Check** | The crash test: 6 scenarios × every month of the term on test clocks, expected vs actual. |
| **Scenario** | A usage pattern to try (see §6). |
| **Expected invoice** | What the contract says the invoice should be, worked out by our calculator (`lib/expected.ts`), in integer cents. |
| **Actual invoice** | What Stripe really generated on the test clock. |
| **Hoot** | A mismatch (red cell). The **first** hoot is highlighted. |
| **Verbatim quote check** | We confirm every quote the AI returns appears word for word in the contract. If not, the term is flagged. |
| **Go-live gate** | Billing activation is blocked until Owl Check passed (on the current compile) + plan active. |
| **Workspace** | One Owlditor user's data (contracts, connection, runs), identified by a signed cookie. |

### Tech words
| Term | Meaning |
|---|---|
| **unpdf** | Open-source library that reads text out of PDFs on our server. Scanned (image-only) PDFs are rejected with a clear message. |
| **Groq / gpt-oss-120b** | The AI provider and model reading the contract. Swappable by a setting (`AI_PROVIDER`): Claude, OpenAI, Gemini, Groq, xAI, or any OpenAI-compatible URL. |
| **JSON mode + zod** | The model must return JSON; zod checks it against our schema (ramp covers every month, Net-30 needs days, etc.). One automatic retry with the errors. |
| **Next.js 16** | Front end and back end in one app. Built to run on **Cloudflare Workers** later (fetch-based Stripe client, WebCrypto, no Node-only APIs). |
| **SQLite / Postgres** | Database is pluggable (`DB_DRIVER`). Demo uses a local SQLite file. |
| **AES-256-GCM** | How customer Stripe keys are encrypted at rest. |

---

## 6. The six Owl Check scenarios

Usage levels are derived from the contract's prepaid commitment, so they make sense for any contract. Numbers below are for the **sample contract** (Cloudloom → Northbeam Logistics, UK · $2,000/mo for months 1–3 then $5,000/mo · $10,000 prepaid · $2.00 per 1,000 calls · Net 30 · 12 months from 2027-01-01).

| Scenario | Usage | What it tests |
|---|---|---|
| **Steady usage** | 300k calls/month ($600) | The normal case; credit never runs out. Total $61,000. |
| **Commit burn-through** | 2M calls/month ($4,000) | Credit runs out in April; usage is then charged. Total $95,000; April invoice $7,000. |
| **Spike on ramp day** | Big usage in the month the price steps up | Ramp boundaries and the phase switch. |
| **Zero-usage month** | No usage in one month | Zero lines, no negative or odd invoices. |
| **Unused credit at term end** | Light use, 2% of the commit per month | Credit left over and expiring at term end. |
| **Final month after term** | Normal usage, plus one more invoice | Last month's usage is billed **after** the term ends (arrears), and is still covered by the credit. |

**The typo demo:** overage typed as **$2.50** instead of **$2.00**:
- Burn-through: Feb and Mar usage ($5,000 each with the typo) uses the whole $10,000 credit early. **April: expected $7,000, Stripe $10,000 → Hoot, +$3,000.** Jan–Mar all match.
- Steady usage: credit never runs out → all green → the bug stays hidden.
- Typo'd contract total: $106,000 vs $95,000 expected in burn-through.
- Fix the price, re-run, 6/6 green.

**Your own contract (OF-2026-0418, NimbusCloud → Acme Robotics):** a 4-month term, $2,000 → $5,000 ramp, $1,000 prepaid, $0.05 per 1,000 calls, auto-charge. The grid shows Jan–Apr, with May for the "final month" scenario.

---

## 7. Stripe APIs we use (the map)

**Customer's account** (through their restricted key):

| API | Calls | Used for | Code |
|---|---|---|---|
| Accounts | `accounts.retrieve` | Validate key, show account name | `api/connection` |
| Products / Prices | `products.create`, `prices.create`, `.list` | Fee per ramp step, metered overage, one-time prepay | `lib/compile.ts` |
| Billing Meters | `billing.meters.create`, `.list` | API-call meter | `lib/compile.ts` |
| Meter events | `billing.meterEvents.create` | Report each scenario month's usage (idempotent `identifier`) | `lib/runner.ts` |
| Customers | `customers.create` | Contract customer; one test customer per scenario on its clock | `compile.ts`, `runner.ts` |
| Subscription Schedules | `subscriptionSchedules.create` | Ramp phases, fee in advance, `days_until_due`, cancel at term end | `compile.ts`, `runner.ts` |
| Credit grants | `billing.creditGrants.create` | Prepaid commitment, applies to metered usage only | `compile.ts`, `runner.ts` |
| Credit balance transactions | `billing.creditBalanceTransactions.list` | How much credit each invoice used | `runner.ts` |
| Test clocks | `testHelpers.testClocks.create / advance / retrieve / list / del` | Owl Check time travel; previous run's clocks cleaned up at the next run | `runner.ts`, `api/owlcheck/start` |
| Invoices | `invoices.list` (lines expanded), `invoices.retrieve` | Actual invoices to compare; customer invoice view | `runner.ts`, invoice route |
| Credit notes | `creditNotes.create` | Correct a questioned line | `api/credit-notes` |

**Owlditor's own platform account** (our key in `.env`, used only to charge for Owlditor):

| API | Used for |
|---|---|
| Products / Prices (seeded by `scripts/seed-platform.ts`) | "Owlditor Growth": $299/month + $15 per audited contract (metered) |
| Checkout Sessions (subscription mode, billing address required) | Customer starts the plan |
| Webhooks (`constructEventAsync`, signature-verified, de-duplicated) | `checkout.session.completed`, `invoice.paid` → plan active; `invoice.payment_failed`, `customer.subscription.deleted` → plan locked |
| Billing Meter `owlditor_contract_audits` | The $15-per-audit usage line |

**Count:** 10+ Stripe products working together. The brief asked for 2+.

**Money flow (important for India rules):** the customer's end-customers pay the customer directly, in the customer's own Stripe account. Owlditor only *configures* that account and *never* holds or forwards anyone's money. Owlditor's own revenue is a normal SaaS subscription through Checkout.

---

## 8. Business impact

**For the customer (a SaaS company):**
- **Stops revenue leakage before it starts.** At 1–5% of ARR (Lago), one caught contract error on a $100k contract can pay for years of Owlditor.
- **Faster contract-to-cash.** Hand-configuring a ramp + commit + usage deal takes hours and a second person to check. Owlditor does it in minutes, with proof.
- **Fewer disputes and credit notes.** Invoices are correct from month one, and every line can be explained with a clause.
- **Audit trail.** Every Stripe object and invoice line points back to the signed sentence: useful for finance, auditors and the customer's procurement team.
- **Confidence to sell usage-based deals.** Complex pricing stops being scary when it's tested before it bills.

**For Stripe:**
- **More Billing adoption.** It lowers the effort of moving complex contracts onto Stripe Billing (meters, schedules, credits).
- **Showcases test clocks** as a product-quality tool, not just a developer toy.
- **Fewer support tickets** about "wrong invoices" that are really configuration mistakes.
- **Distribution as a Stripe App.** It can be installed from the Stripe App Marketplace with OAuth (roadmap).

**Our business model (hypothesis):** $299/month + $15 per audited contract, sold to RevOps/finance at US/UK/EU B2B SaaS companies on Stripe. Charged through Stripe Billing itself.

---

## 9. Questions the Stripe team may ask, with answers

**Product**
1. **Why can't I just use test clocks in the Dashboard?** You can. But someone still has to work out what each invoice *should* be and compare 6 scenarios × 12+ months by hand. Owlditor derives the expected numbers from the signed contract, runs it all automatically, and blocks go-live on any mismatch.
2. **What if the AI reads the contract wrong?** Three guards: every term must come with an exact quote that we verify exists in the document; a schema check (e.g. the ramp must cover every month); and a human approves every value before anything is built. The AI never calculates money.
3. **What if the contract itself is ambiguous?** The term gets low confidence or fails the quote check and is flagged on the Review screen. The human decides.
4. **Which contracts can you handle today?** Fixed fee with ramps, fee in advance, prepaid commitment drawn down by usage, metered overage in arrears, Net-N or auto-charge, one currency, fixed term. Not yet: tiered/volume pricing, mid-term amendments, multi-currency, tax, discounts/coupons.
5. **How long does an Owl Check take?** A few minutes for a full term: 6 clocks advance in parallel, one month per step, waiting for Stripe to finish each advance.

**Stripe technical**
6. **How do you model the prepaid commitment?** A one-time price on the first invoice (the customer pays the $10k), plus a **credit grant** for the same amount, which Stripe applies only to metered usage at invoice finalization. That matches "the commitment is drawn down by usage, not by the platform fee".
7. **How do you model the ramp?** A **Subscription Schedule** with one phase per ramp step, each with its own fixed monthly price, proration off, ending (cancel) at term end.
8. **How did you get meters to work on test clocks?** Our sandbox test T1 found that Stripe validates meter-event timestamps against the **test clock's frozen time** (+5 minutes), not the real time. So we report each month's usage with a timestamp inside that simulated month.
9. **Do you respect test clock limits?** Yes: one customer per clock, one-month advances (the limit is 2 intervals per call), at most 13 invoices per subscription (under the 20/day limit). The previous run's clocks are deleted when a new run starts; the latest run is kept so you can inspect its invoices in the Dashboard (Billing → Subscriptions → Simulations).
10. **How do you compare invoices?** Line by line in integer cents: fee, usage, credit applied, total. A mismatch reports the first month it appears and the difference.
11. **What about auto-charge contracts on test clocks?** Each test customer gets Stripe's test card (`pm_card_visa`) as default payment method. Otherwise the first payment fails, Stripe cancels the subscription, and no further invoices are produced (we hit this in our first live run and fixed it).
12. **Webhooks: how do you handle duplicates and security?** Signature verification with `constructEventAsync` on the raw body; each event id is stored and processed once.
13. **Which API version?** Pinned to `2026-11-18.endive`.
14. **Why not Metronome?** Stripe recommends Metronome for new complex-contract integrations, and compiling to Metronome is our production roadmap. The brief asked for Billing/meters/credits, and they cover this contract shape well.
15. **How does a customer connect?** Today: a restricted key with only the permissions needed (Products, Prices, Customers, Subscriptions/Schedules, Invoices, Credit notes, Meters, Credit grants, Test clocks; Account read). It's validated and stored encrypted, and only the last 4 characters are ever shown. Next: a Stripe App with OAuth install.

**Security and compliance**
16. **Do you touch money?** No. We configure the customer's own account. Payments go straight from their customers to them. Owlditor only bills its own subscription via Checkout.
17. **Where is the contract data sent?** The PDF is parsed on our server. Only the extracted text goes to the AI provider the operator configures. Keys and secrets never reach the browser.
18. **Is it production-ready?** It's a hackathon MVP running against sandboxes on a laptop. It's built to deploy on Cloudflare Workers (fetch-based Stripe client, WebCrypto, pluggable Postgres/SQLite).

**Business**
19. **Who buys this, and why now?** RevOps/finance at B2B SaaS companies moving to usage and hybrid pricing. More complex deals mean more hand-entry and more leakage (42% mismatch rate per Orb).
20. **How do you make money?** $299/month + $15 per contract audited, billed on Stripe. One caught error usually exceeds a year's fee.
21. **Competition?** Billing platforms (Orb, Metronome, Lago) *run* billing. CPQ tools *quote* it. Owlditor sits between the signed contract and Stripe and *proves* the configuration is right before it bills.
22. **What's next?** Stripe App + OAuth, Metronome target, amendments, tiered pricing, multi-currency, a CI-style "re-check on every price change", and Slack alerts on Hoots.

---

## 10. Honest limits (say them before they're found)

- **Sandbox only.** The go-live stamp marks the contract live in Owlditor; we don't create live-mode billing in the demo.
- **Contract shapes are limited** (see Q4).
- **AI quality depends on the PDF.** Scanned images aren't supported (no OCR yet); unusual wording may need manual edits on Review.
- **Test clocks are time-consuming.** Every month is a real Stripe advance, so a 12-month term takes a few minutes.
- **Pricing is a hypothesis**, not validated with paying customers yet.
- **Local demo:** runs on a laptop; the Workers deployment is designed for but not live.

---

## 11. Before you present (checklist)

- [ ] `npm run dev` running; http://localhost:3000/api/ai/status shows Groq + `openai/gpt-oss-120b`.
- [ ] `stripe listen` running (needed for the plan to unlock after Checkout).
- [ ] Customer sandbox key ready to paste (restricted `rk_test_…` preferred).
- [ ] One full dry run with **`samples/sample-contract.pdf`**, then a second with your own PDF.
- [ ] Test card for Checkout: **4242 4242 4242 4242**, any future date, any CVC; enter a billing address.
- [ ] Have the Stripe Dashboard open on **Billing → Subscriptions → Simulations** to show the real test clocks and invoices if asked "is this really Stripe?"
