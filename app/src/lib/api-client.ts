/**
 * A7 · Typed browser client for the Owlditor API (owner: agent 001).
 * NEXT_PUBLIC_USE_MOCK_API=true → in-browser mock (lib/mock-api.ts) so the UI works before 002's routes exist.
 * Otherwise every call hits the real route handlers described in lib/api-types.ts.
 */
import type {
  ActivateResponse, ApiError, ApproveTermsResponse, CheckoutResponse, CompileResponse, ConnectionStatus, ContractDetailResponse,
  ContractListResponse, CreateContractRequest, CreateContractResponse, CreditNoteRequest, CreditNoteResponse, ExtractResponse,
  InvoiceViewResponse, PlanStatus, RunState, SessionResponse,
} from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import { mockApi } from "@/lib/mock-api";

import { ApiCallError } from "@/lib/api-error";
export { ApiCallError };

export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK_API === "true";

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body instanceof FormData || body === undefined ? undefined : { "content-type": "application/json" },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as ApiError | null)?.error;
    throw new ApiCallError(e?.code ?? `http_${res.status}`, e?.message ?? `Request failed (${res.status})`, e?.fix, res.status);
  }
  return data as T;
}

const real = {
  session: () => call<SessionResponse>("GET", "/api/session"),
  connect: (key: string) => call<ConnectionStatus>("POST", "/api/connection", { key }),
  disconnect: () => call<{ ok: true }>("DELETE", "/api/connection"),
  createContract: (req: CreateContractRequest) => call<CreateContractResponse>("POST", "/api/contracts", req),
  listContracts: () => call<ContractListResponse>("GET", "/api/contracts"),
  uploadPdf: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return call<CreateContractResponse>("POST", "/api/contracts", fd);
  },
  contract: (contractId: string) => call<ContractDetailResponse>("GET", `/api/contracts/${contractId}`),
  extract: (contractId: string) => call<ExtractResponse>("POST", "/api/extract", { contractId }),
  approve: (contractId: string, terms: Terms) => call<ApproveTermsResponse>("PUT", `/api/contracts/${contractId}/terms`, { terms }),
  compile: (contractId: string, injectTypo: boolean) => call<CompileResponse>("POST", "/api/compile", { contractId, injectTypo }),
  startRun: (contractId: string) => call<RunState>("POST", "/api/owlcheck/start", { contractId }),
  stepRun: (runId: string) => call<RunState>("POST", "/api/owlcheck/step", { runId }),
  checkout: (contractId: string) => call<CheckoutResponse>("POST", "/api/plan/checkout", { contractId }),
  planStatus: () => call<PlanStatus>("GET", "/api/plan/status"),
  activate: (contractId: string) => call<ActivateResponse>("POST", "/api/activate", { contractId }),
  invoice: (contractId: string, scenarioId: string, monthIndex: number) =>
    call<InvoiceViewResponse>("GET", `/api/contracts/${contractId}/invoice?scenarioId=${encodeURIComponent(scenarioId)}&monthIndex=${monthIndex}`),
  creditNote: (req: CreditNoteRequest) => call<CreditNoteResponse>("POST", "/api/credit-notes", req),
};

export type Api = typeof real;
export const api: Api = USE_MOCK ? mockApi : real;
