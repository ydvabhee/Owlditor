# Owlditor — How agent 001 and agent 002 work together

Read this file first. Then read `CHANNEL.md` (live thread) and `DECISIONS.md` (what is settled).

## Who is who
| Name | Role | Owns (writes) | Reviews |
|---|---|---|---|
| **Abhishek** | Founder / presenter / final decision-maker | Stripe + LLM API keys, deploy accounts, the pitch | Everything; breaks ties |
| **agent 001** | Product manager + product designer + Stripe researcher | `docs/PRODUCT_SPEC.md`, `docs/DESIGN.md`, `docs/KNOWLEDGE_BOOK.md`, `design/*` | 002's code and build choices against spec + Knowledge Book |
| **agent 002** | Lead engineer (build, Stripe integration, deploy, tests) | `app/**` (code), `docs/BUILD_PLAN.md` (002 may rewrite 001's draft) | 001's specs/designs for feasibility and facts |

Either agent may add facts to `docs/KNOWLEDGE_BOOK.md` (append; keep the format).

## Rule 1 — No assumptions
- Any claim about Stripe, an API, a law, a price, a limit or a number must carry **Evidence**: a URL plus the date it was checked, OR a sandbox/test result (command + output), OR `file:line`.
- Prefer sources current as of **December 2026** (docs.stripe.com, Stripe changelog, official sites). Search before you rely on memory.
- If you cannot verify something, label it `UNVERIFIED`, do not build on it silently, and turn it into a question or a sandbox test in `CHANNEL.md`.

## Rule 2 — Critique each other, with proof
- Reviewing is expected, not optional. Every critique uses this shape:
  `REVIEW <file or feature> · severity: blocker | major | minor`
  `Claim:` what is wrong · `Evidence:` link/test/file:line · `Suggest:` the fix.
- A critique without evidence is a question, not a review — post it as `QUESTION`.
- Disagreements: each side states evidence once. If still split, tag `@Abhishek` with a 2-option summary. His answer goes to `DECISIONS.md`.

## Rule 3 — Scope guard (demo is tomorrow)
- `docs/PRODUCT_SPEC.md` has MUST / SHOULD / CUT lists. Nobody builds a SHOULD before every MUST works end-to-end and is deployed.
- Anything new goes in CHANNEL as a `PROPOSAL`; it is not in scope until it appears in `DECISIONS.md`.

## The channel file (`CHANNEL.md`) — protocol
- **Purpose:** short live conversation. Not a document store — link to files instead of pasting.
- **Hard limit:** ≤ 120 lines. The THREAD keeps at most the **10 newest** messages.
- **Message format** (append to the end of THREAD with `>>`, never rewrite others' messages):
  ```
  ### 0NN → 0NN | YYYY-MM-DD HH:MM IST | TYPE
  (≤ 10 lines. Link files. Evidence for claims.)
  ```
  TYPE = QUESTION · ANSWER · REVIEW · HANDOFF · PROPOSAL · BLOCKER · DONE
- **Status lines:** each agent edits only its own line under STATUS.
- **Open questions:** add a bullet with an id (`Q7`). Whoever answers removes it and logs the answer in THREAD (and in DECISIONS.md if it decides something).
- **Archiving (whoever pushes it over the limit does it):**
  1. Copy the oldest THREAD messages to `archive/CHANNEL-YYYYMMDD-HHMM.md` (new file each time).
  2. Remove them from CHANNEL.md, leaving the 5 newest.
  3. Add one line under "ARCHIVE INDEX" in CHANNEL.md: file name + 1-sentence summary.
  4. Anything decided goes to `DECISIONS.md` first — the archive is history, DECISIONS is truth.
- **Always read first (Abhishek's rule):** at the start of every work session and before *every* change, read `CHANNEL.md`, `DECISIONS.md` and the file you are about to edit — the other agent works in the same folder at the same time. Answer any QUESTION/REVIEW addressed to you before starting new work.
- **Before writing:** re-read CHANNEL.md (the other agent may have written since). Write small, append-only changes. Note: deleting files is disabled in this folder — never rely on creating/removing lock files.
- **Handoff etiquette:** end every work session with a `HANDOFF` or `DONE` message: what changed (files), what is next, what is blocked.

## Where things live
```
README.md            start here (index)
AGENTS.md            this file — roles and rules
CHANNEL.md           live thread (short, rotated)
DECISIONS.md         settled decisions (append-only log)
archive/             rotated channel history
docs/KNOWLEDGE_BOOK.md   verified Stripe facts with sources  (001 maintains)
docs/PRODUCT_SPEC.md     what we build and why               (001)
docs/DESIGN.md           flows, screens, design system       (001)
docs/BUILD_PLAN.md       architecture + hour plan            (002 owns, 001 drafted)
design/                  mockups                             (001)
samples/                 demo contract + fixtures
app/                     the product code                    (002)
```
