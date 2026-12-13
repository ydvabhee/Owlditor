/**
 * A7 · In-browser stand-in for the Stripe-side API (owner: agent 001). Same signatures as lib/api-client.ts `real`.
 * Contract reading is REAL (D10): createContract/uploadPdf/extract call POST /api/extract/preview (local PDF parser + the
 * configured AI provider). Only the Stripe routes 002 hasn't built yet (connect, compile, Owl Check, plan) are simulated.
 * It runs the REAL pure logic (expected.ts / compare.ts / scenarios.ts): the "Stripe actual" invoices are computed
 * from the compiled terms (with the typo if injected), one month per step — so the demo story is the same as live.
 * Never used when NEXT_PUBLIC_USE_MOCK_API !== "true".
 */
import type {
  ActivateResponse, ApproveTermsResponse, CheckoutResponse, CompileResponse, CompiledObject, ConnectionStatus,
  ContractDetailResponse, ContractListResponse, ContractSummary, CreateContractRequest, CreateContractResponse, CreditNoteRequest, CreditNoteResponse, ExtractResponse,
  InvoiceViewResponse, PlanStatus, RunState, SessionResponse,
} from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import { computeExpectedInvoices, totalOf } from "@/lib/expected";
import { compareInvoices, explainMismatch } from "@/lib/compare";
import { SCENARIOS, monthLabel } from "@/lib/scenarios";
import { SAMPLE_CONTRACT_TEXT } from "@/lib/fixtures/sample-contract";
import { ApiCallError } from "@/lib/api-error";
import { plannedObjects } from "@/lib/compile-preview";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();

type MockContract = { summary: ContractSummary; text: string; terms: Terms | null; compiledTerms: Terms | null; typo: boolean; runId: string | null; objects: CompiledObject[]; extracted: ExtractResponse | null };

/** Real extraction through the server (local PDF parser + configured AI provider). */
async function realExtract(body: FormData | { source: "sample" } | { source: "text"; text: string }): Promise<ExtractResponse> {
  const res = await fetch("/api/extract/preview", {
    method: "POST",
    headers: body instanceof FormData ? undefined : { "content-type": "application/json" },
    body: body instanceof FormData ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiCallError(data?.error?.code ?? `http_${res.status}`, data?.error?.message ?? "Extraction failed.", data?.error?.fix, res.status);
  return data as ExtractResponse;
}

function newContract(name: string, text: string, extracted: ExtractResponse | null): MockContract {
  const id = `ctr_${Math.random().toString(36).slice(2, 10)}`;
  const summary: ContractSummary = { id, name, status: extracted ? "extracted" : "uploaded", createdAt: now() };
  const c: MockContract = { summary, text, terms: extracted?.terms ?? null, compiledTerms: null, typo: false, runId: null, objects: [], extracted };
  state.contracts.set(id, c);
  return c;
}
const state: {
  connection: ConnectionStatus | null;
  plan: PlanStatus;
  contracts: Map<string, MockContract>;
  runs: Map<string, { contractId: string; step: number; run: RunState }>;
} = { connection: null, plan: { status: "none" }, contracts: new Map(), runs: new Map() };

function contract(id: string): MockContract {
  const c = state.contracts.get(id);
  if (!c) throw new ApiCallError("not_found", "That contract doesn't exist any more. Load it again.");
  return c;
}

function compiledObjects(t: Terms, typo: boolean): CompiledObject[] {
  return plannedObjects(t, typo).map((o) => (o.kind === "settings" ? o : { ...o, stripeId: `${o.kind}_mock${Math.random().toString(36).slice(2, 8)}` }));
}

function buildRun(runId: string, c: MockContract, step: number): RunState {
  const terms = c.terms!, billed = c.compiledTerms!;
  const scenarios = [];
  const mismatches = [];
  for (const s of SCENARIOS) {
    const usage = s.usage(terms);
    const opts = { includeFinalArrearsInvoice: s.checksFinalInvoice };
    const expected = computeExpectedInvoices(terms, usage, opts);
    const actualAll = computeExpectedInvoices(billed, usage, opts);
    const actual = actualAll.map((inv, i) => (i < step ? inv : null));
    const labels = expected.map((_, i) => monthLabel(terms.term.startDate, i));
    const cmp = compareInvoices(expected, actual, labels);
    const done = step >= expected.length;
    if (cmp.firstMismatch !== null) {
      const hidden = cmp.hiddenDiffMonths.filter((m) => m < cmp.firstMismatch!).length;
      mismatches.push(explainMismatch(terms, s.id, cmp.firstMismatch, expected[cmp.firstMismatch], actualAll[cmp.firstMismatch], hidden));
    }
    scenarios.push({
      id: s.id,
      name: s.name,
      description: s.describe(usage, terms),
      status: cmp.firstMismatch !== null ? ("failed" as const) : done ? ("passed" as const) : ("running" as const),
      months: cmp.months,
      expectedTotalCents: totalOf(expected),
      actualTotalCents: done ? totalOf(actualAll) : null,
    });
  }
  const maxLen = Math.max(...scenarios.map((s) => s.months.length));
  const finished = step >= maxLen;
  return {
    runId,
    contractId: c.summary.id,
    status: !finished ? "running" : scenarios.some((s) => s.status === "failed") ? "failed" : "passed",
    scenarios,
    mismatches,
  };
}

export const mockApi = {
  async session(): Promise<SessionResponse> {
    await wait(80);
    const contracts = [...state.contracts.values()].map((c) => c.summary).reverse();
    const latest = contracts[0]?.id ?? null;
    return { workspaceId: "ws_mock", connection: state.connection, plan: state.plan, latestContractId: latest, contracts };
  },
  async listContracts(): Promise<ContractListResponse> {
    await wait(80);
    return { contracts: [...state.contracts.values()].map((c) => c.summary).reverse() };
  },
  async connect(key: string): Promise<ConnectionStatus> {
    await wait(500);
    const k = key.trim();
    if (!/^(rk|sk)_(test|live)_[A-Za-z0-9]{8,}$/.test(k)) {
      throw new ApiCallError("invalid_key", "That doesn't look like a Stripe secret key.", "Sandbox restricted keys start with rk_test_.");
    }
    state.connection = { accountId: "acct_mockNorthbeam", accountName: "Northbeam demo sandbox", mode: k.includes("_live_") ? "live" : "sandbox", auth: "restricted_key", keyLast4: k.slice(-4), connectedAt: now() };
    return state.connection;
  },
  async disconnect(): Promise<{ ok: true }> {
    await wait(200);
    state.connection = null;
    return { ok: true };
  },
  async createContract(req: CreateContractRequest): Promise<CreateContractResponse> {
    await wait(250);
    const text = req.source === "sample" ? SAMPLE_CONTRACT_TEXT : req.text;
    const name = req.source === "sample" ? "Order form CL-2027-0142 · Northbeam Logistics Ltd" : "Uploaded contract";
    const c = newContract(name, text, null);
    return { contract: c.summary, sourceText: text };
  },
  async uploadPdf(file: File): Promise<CreateContractResponse> {
    const fd = new FormData();
    fd.append("file", file);
    const ex = await realExtract(fd);
    const c = newContract(`Order form ${ex.terms.contractId} · ${ex.terms.customer.legalName}`, ex.sourceText, ex);
    return { contract: c.summary, sourceText: ex.sourceText };
  },
  async contract(contractId: string): Promise<ContractDetailResponse> {
    await wait(120);
    const c = contract(contractId);
    const run = c.runId ? state.runs.get(c.runId)?.run ?? null : null;
    return { contract: c.summary, sourceText: c.text, terms: c.terms, objects: c.objects, typoInjected: c.typo, latestRun: run };
  },
  async extract(contractId: string): Promise<ExtractResponse> {
    const c = contract(contractId);
    const ex = c.extracted ?? (await realExtract(c.text === SAMPLE_CONTRACT_TEXT ? { source: "sample" } : { source: "text", text: c.text }));
    c.extracted = ex;
    c.terms = structuredClone(ex.terms);
    c.text = ex.sourceText || c.text;
    c.summary.status = "extracted";
    return ex;
  },
  async approve(contractId: string, terms: Terms): Promise<ApproveTermsResponse> {
    await wait(200);
    const c = contract(contractId);
    c.terms = structuredClone(terms);
    c.summary.status = "approved";
    return { contract: c.summary };
  },
  async compile(contractId: string, injectTypo: boolean): Promise<CompileResponse> {
    await wait(900);
    const c = contract(contractId);
    if (!state.connection) throw new ApiCallError("not_connected", "Connect a Stripe account first.");
    const t = c.terms!;
    c.typo = injectTypo;
    c.compiledTerms = injectTypo ? { ...t, overage: { ...t.overage, pricePerUnitSize: 2.5 } } : structuredClone(t);
    c.summary.status = "compiled";
    c.objects = compiledObjects(t, injectTypo);
    return { contract: c.summary, objects: c.objects, typoInjected: injectTypo };
  },
  async startRun(contractId: string): Promise<RunState> {
    await wait(400);
    const c = contract(contractId);
    if (!c.compiledTerms) throw new ApiCallError("not_compiled", "Compile the contract before running the Owl Check.");
    const runId = `run_${Math.random().toString(36).slice(2, 10)}`;
    c.runId = runId;
    const run = buildRun(runId, c, 0);
    state.runs.set(runId, { contractId, step: 0, run });
    return run;
  },
  async stepRun(runId: string): Promise<RunState> {
    await wait(220);
    const r = state.runs.get(runId);
    if (!r) throw new ApiCallError("not_found", "Run not found.");
    r.step += 1;
    r.run = buildRun(runId, contract(r.contractId), r.step);
    if (r.run.status !== "running") contract(r.contractId).summary.status = r.run.status === "passed" ? "checked" : "compiled";
    return r.run;
  },
  async checkout(): Promise<CheckoutResponse> {
    await wait(300);
    state.plan = { status: "pending" };
    // Simulates the Stripe redirect + webhook: the plan turns active shortly after.
    setTimeout(() => (state.plan = { status: "active", planName: "Growth" }), 1500);
    return { url: "#mock-checkout" };
  },
  async planStatus(): Promise<PlanStatus> {
    await wait(100);
    return state.plan;
  },
  async activate(contractId: string): Promise<ActivateResponse> {
    await wait(400);
    const c = contract(contractId);
    const run = c.runId ? state.runs.get(c.runId)?.run : null;
    if (!run || run.status !== "passed") throw new ApiCallError("gate_locked", "Locked until every scenario matches the contract.");
    if (state.plan.status !== "active") throw new ApiCallError("gate_locked", "Locked until your Owlditor plan is active.");
    c.summary.status = "live";
    return { contract: c.summary, firstInvoiceDate: c.terms!.term.startDate };
  },
  async invoice(contractId: string, scenarioId: string, monthIndex: number): Promise<InvoiceViewResponse> {
    await wait(200);
    const c = contract(contractId);
    const t = c.terms!;
    const s = SCENARIOS.find((x) => x.id === scenarioId) ?? SCENARIOS[1];
    const inv = computeExpectedInvoices(c.compiledTerms ?? t, s.usage(t), { includeFinalArrearsInvoice: s.checksFinalInvoice })[monthIndex];
    const quotes: Record<string, string> = {};
    for (const x of [t.customer, t.currency, t.term, ...t.ramp, t.feeTiming, t.overage, t.paymentTerms, ...(t.prepaidCommit ? [t.prepaidCommit] : [])]) quotes[x.clause] = x.quote;
    return {
      vendorName: t.vendorName,
      customerName: t.customer.legalName,
      invoice: { ...inv, stripeInvoiceId: "in_mock" },
      dueDate: t.paymentTerms.daysUntilDue ? addDays(inv.invoiceDate, t.paymentTerms.daysUntilDue) : null,
      clauseQuotes: quotes,
    };
  },
  async creditNote(req: CreditNoteRequest): Promise<CreditNoteResponse> {
    await wait(400);
    void req;
    return { creditNoteId: `cn_mock_${Math.random().toString(36).slice(2, 8)}` };
  },
};

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
