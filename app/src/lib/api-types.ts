/**
 * A3 · Shared API contract between the UI (agent 001) and the route handlers (agent 002).
 * Owner: 001 · Reviewer: 002. Change only via a CHANNEL message; both sides compile against this file.
 *
 * Conventions
 * - All money on the wire is INTEGER CENTS in the contract currency (Stripe-native). Terms (lib/terms.ts) use major units.
 * - Every route returns either the success type or `ApiError` with a non-2xx status.
 * - Two Stripe contexts (KB §8): "customer" = the workspace's connected account (compile, Owl Check, activate);
 *   "platform" = Owlditor's own account (plan Checkout + webhooks). Never mix them.
 * - Secrets (restricted keys) never appear in any response.
 */
import type { Terms } from "@/lib/terms";

export type ApiError = { error: { code: string; message: string; fix?: string } };

// ---------- Session / workspace ----------
export type ConnectionStatus = {
  accountId: string; // acct_…
  accountName: string; // business/display name from Stripe
  mode: "sandbox" | "live";
  auth: "restricted_key" | "oauth";
  keyLast4: string;
  connectedAt: string; // ISO
};
export type PlanStatus = { status: "none" | "pending" | "active" | "past_due"; planName?: string };
/** GET /api/session → creates the anonymous workspace cookie if missing. */
export type SessionResponse = {
  workspaceId: string;
  connection: ConnectionStatus | null;
  plan: PlanStatus;
  latestContractId: string | null;
  contracts?: ContractSummary[];
};

// ---------- Connect Stripe (B5) ----------
/** POST /api/connection  body: ConnectRequest → ConnectionStatus. 400 with ApiError.fix naming the missing permission. */
export type ConnectRequest = { key: string };
/** DELETE /api/connection → { ok: true } */
export type DisconnectResponse = { ok: true };

// ---------- Contracts + extraction (B6) ----------
export type ContractStatus = "uploaded" | "extracted" | "approved" | "compiled" | "checked" | "live";
export type ContractSummary = { id: string; name: string; status: ContractStatus; createdAt: string };
/** GET /api/contracts → all contracts/projects in the current workspace, newest first. */
export type ContractListResponse = { contracts: ContractSummary[] };
/** POST /api/contracts  body: { source: "sample" } | { source: "text"; text: string }  (PDF upload: multipart field "file") */
export type CreateContractRequest = { source: "sample" } | { source: "text"; text: string };
export type CreateContractResponse = { contract: ContractSummary; sourceText: string };
/** GET /api/contracts/:id → everything the UI needs to resume (page reload, return from Checkout). */
export type ContractDetailResponse = {
  contract: ContractSummary;
  sourceText: string;
  terms: Terms | null; // approved terms if approved, else extracted draft, else null
  objects: CompiledObject[]; // empty until compiled
  typoInjected: boolean;
  latestRun: RunState | null;
};
/** POST /api/extract  body: { contractId } → terms + any quotes not found verbatim (AC1). */
export type ExtractRequest = { contractId: string };
export type ExtractMeta = { parser: "local" | "ai" | "text"; pages: number | null; ai: { provider: string; label: string; model: string }; attempts: number; fileName: string | null };
export type ExtractResponse = { terms: Terms; sourceText: string; unverified: string[]; meta?: ExtractMeta };
/** PUT /api/contracts/:id/terms  body: { terms } → approves (server re-validates with the zod schema). */
export type ApproveTermsRequest = { terms: Terms };
export type ApproveTermsResponse = { contract: ContractSummary };

// ---------- Compile (B7) ----------
export type CompiledObject = {
  kind: "meter" | "price" | "metered_price" | "schedule" | "credit_grant" | "invoice_item" | "settings";
  label: string; // human sentence shown in the UI, e.g. "Overage $2.00 per 1,000 calls (metered)"
  clauseRefs: string[]; // ["4.2"]
  stripeId?: string; // created object id (absent for "settings")
  dashboardUrl?: string;
};
/** POST /api/compile  body: CompileRequest → objects created in the CUSTOMER account. `injectTypo` = demo control (overage $2.50). */
export type CompileRequest = { contractId: string; injectTypo?: boolean };
export type CompileResponse = { contract: ContractSummary; objects: CompiledObject[]; typoInjected: boolean };

// ---------- Owl Check (B8 runner + A5/A6 logic) ----------
export type LineKind = "fee" | "prepay" | "usage" | "credit";
export type InvoiceLine = { kind: LineKind; description: string; amountCents: number; clauseRef: string | null; quantity?: number };
/** One invoice reduced to comparable lines. 002 maps Stripe invoices into this shape (credit-grant usage → kind "credit", negative). */
export type InvoiceBreakdown = { invoiceDate: string; lines: InvoiceLine[]; totalCents: number; stripeInvoiceId?: string };

export type MonthState = "pending" | "match" | "mismatch";
export type MonthCell = {
  index: number; // 0-based invoice number within the term
  label: string; // "Jan"
  state: MonthState;
  expectedCents: number;
  actualCents: number | null;
  firstMismatch?: boolean;
};
export type ScenarioStatus = "pending" | "running" | "passed" | "failed" | "error";
export type ScenarioState = {
  id: string; // template id from lib/scenarios.ts
  name: string;
  description: string;
  status: ScenarioStatus;
  months: MonthCell[];
  expectedTotalCents: number;
  actualTotalCents: number | null;
  errorMessage?: string;
};
export type Mismatch = {
  scenarioId: string;
  monthIndex: number;
  clauseRef: string | null;
  clauseQuote: string | null;
  expected: InvoiceBreakdown;
  actual: InvoiceBreakdown;
  differenceCents: number; // actual − expected
  explanation: string; // one plain sentence (S3 "why")
};
export type RunStatus = "running" | "passed" | "failed" | "error";
export type RunState = { runId: string; contractId: string; status: RunStatus; scenarios: ScenarioState[]; mismatches: Mismatch[] };
/** POST /api/owlcheck/start  body: { contractId } → RunState (status "running"). */
export type StartRunRequest = { contractId: string };
/** POST /api/owlcheck/step  body: { runId } → RunState. The UI calls this in a loop until status !== "running". Each call must return in < 10 s. */
export type StepRunRequest = { runId: string };

// ---------- Owlditor plan (platform account, B9) ----------
/** POST /api/plan/checkout  body: CheckoutRequest → { url } (Stripe-hosted Checkout, subscription mode).
 *  success_url = `${APP_URL}/?c=${contractId}&checkout=success` so the UI resumes on Go live. */
export type CheckoutRequest = { contractId?: string };
export type CheckoutResponse = { url: string };
/** GET /api/plan/status → PlanStatus (UI polls every 2 s after returning from Checkout, AC5). */

// ---------- Go live (B9) ----------
/** POST /api/activate  body: { contractId } → 409 ApiError unless latest run passed AND plan active. */
export type ActivateRequest = { contractId: string };
export type ActivateResponse = { contract: ContractSummary; firstInvoiceDate: string };

// ---------- Customer's invoice view (SHOULD S1/S2) ----------
/** GET /api/contracts/:id/invoice?scenarioId=&monthIndex= → one simulated invoice with clause links. */
export type InvoiceViewResponse = { vendorName: string; customerName: string; invoice: InvoiceBreakdown; dueDate: string | null; clauseQuotes: Record<string, string> };
/** POST /api/credit-notes  body: { stripeInvoiceId, lineIndex, reason } → { creditNoteId, amountCents?, invoiceTotalCents? } */
export type CreditNoteRequest = { stripeInvoiceId: string; lineIndex: number; reason: string };
export type CreditNoteResponse = { creditNoteId: string; amountCents?: number; invoiceTotalCents?: number };
