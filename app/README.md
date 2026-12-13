# Owlditor — Local Run Guide (`app/`)

Run Owlditor locally against real Stripe sandboxes and either SQLite (zero-daemon default) or local PostgreSQL.

## 1. Prerequisites
- **Node.js 22+** (`v24.13.0` tested) and `npm`
- **Stripe CLI** (`stripe version` ≥ `v1.56.3`, installed via `brew install stripe/stripe-cli/stripe`)
- **Two Stripe sandboxes** (or one sandbox for platform + one customer sandbox with a restricted key `rk_test_...`)
- **AI key** for contract extraction (e.g. `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or Groq/Gemini — see `src/lib/ai/config.ts`)
- *(Optional)* **PostgreSQL** if using `DB_DRIVER=postgres` instead of `DB_DRIVER=sqlite`

## 2. Install & Configure `.env`
```bash
cd app
npm install
cp .env.example .env
```

Fill in `app/.env`:
- `STRIPE_PLATFORM_SECRET_KEY` (`sk_test_...` from Owlditor's platform sandbox)
- `NEXT_PUBLIC_STRIPE_PLATFORM_PUBLISHABLE_KEY` (`pk_test_...` from the same sandbox)
- `ENCRYPTION_KEY` (32-byte base64: `openssl rand -base64 32`)
- `DB_DRIVER=sqlite` (writes `./data/owlditor.db` automatically) **or** `DB_DRIVER=postgres` with `DATABASE_URL=postgres://localhost:5432/owlditor`
- AI extraction key (`ANTHROPIC_API_KEY`, or set `AI_PROVIDER=groq` / `openai` / `gemini` + matching key)
- `NEXT_PUBLIC_USE_MOCK_API=false` (to hit the real API routes)

## 3. Seed Owlditor's Platform Catalog (optional — Checkout also auto-seeds)
```bash
npx tsx scripts/seed-platform.ts
```

## 4. Start Stripe Webhook Forwarding (Terminal 1)
Log into the **platform** sandbox (or run with `STRIPE_API_KEY` set to `STRIPE_PLATFORM_SECRET_KEY`):
```bash
stripe listen \
  --events checkout.session.completed,invoice.paid,invoice.payment_failed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted \
  --forward-to localhost:3000/api/webhooks
```
Copy the printed `whsec_...` into `STRIPE_PLATFORM_WEBHOOK_SECRET` in `app/.env`.

## 5. Start the App (Terminal 2)
```bash
cd app
npm run dev
```
Open **http://localhost:3000**.

## 6. Switching DB Driver (AC8)
- **SQLite (local file):** `DB_DRIVER=sqlite` and `SQLITE_PATH=./data/owlditor.db`
- **PostgreSQL:** `DB_DRIVER=postgres` and `DATABASE_URL=postgres://localhost:5432/owlditor`
Tables are created automatically on first request (`src/lib/db/`), and canonical SQL schemas live in `app/drizzle/`.

## 7. Verify Tests & Build
```bash
cd app
npm run typecheck
npm test
npm run build
```
