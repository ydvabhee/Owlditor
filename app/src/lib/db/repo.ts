/**
 * B3 · Dialect-agnostic database repository contract (owner: agent 002 · D7, AC7, AC8).
 * Every read/write is scoped to `workspaceId` so tenants are strictly isolated.
 */
import type {
  CompiledObject,
  ConnectionStatus,
  ContractStatus,
  ContractSummary,
  InvoiceBreakdown,
  PlanStatus,
  RunState,
  RunStatus,
} from "@/lib/api-types";
import type { Terms } from "@/lib/terms";

export type CompileMeta = {
  compiledAt: string;
  /** Stripe customer created by compile in the connected account. Optional: contracts compiled before step 1 lack it. */
  customerId?: string;
  meterId: string;
  meterEventName: string;
  meteredPriceId: string;
  rampPriceIds: string[];
  prepayPriceId: string | null;
  typoInjected: boolean;
};

export type StoredConnection = ConnectionStatus & {
  workspaceId: string;
  /** AES-256-GCM encrypted Stripe restricted/secret key; NEVER return to clients. */
  secretEnc: string;
};

export type StoredPlan = PlanStatus & {
  workspaceId: string;
  platformCustomerId: string | null;
  platformSubscriptionId: string | null;
  checkoutSessionId: string | null;
  updatedAt: string;
};

export type StoredContract = {
  id: string;
  workspaceId: string;
  name: string;
  status: ContractStatus;
  sourceText: string;
  terms: Terms | null;
  objects: CompiledObject[];
  compileMeta: CompileMeta | null;
  typoInjected: boolean;
  firstInvoiceDate: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ScenarioPhase = "advance_mid" | "wait_mid" | "report_usage" | "advance_end" | "wait_end" | "done";

export type ScenarioCursor = {
  scenarioId: string;
  clockId: string;
  customerId: string;
  scheduleId: string;
  creditGrantId: string | null;
  /** 0-based invoice index currently being simulated (0..months or 0..months-1). */
  monthIndex: number;
  phase: ScenarioPhase;
  /** Timestamp (unix seconds) the clock is advancing toward when phase is wait_mid / wait_end. */
  targetTime: number;
  actualInvoices: (InvoiceBreakdown | null)[];
  errorMessage?: string;
};

export type RunnerInternalState = {
  contractId: string;
  compiledAt: string;
  auditMeterReported: boolean;
  cursors: ScenarioCursor[];
};

export type StoredRun = {
  runId: string;
  contractId: string;
  workspaceId: string;
  status: RunStatus;
  runState: RunState;
  runnerState: RunnerInternalState;
  createdAt: string;
  updatedAt: string;
};

export function toContractSummary(c: StoredContract): ContractSummary {
  return { id: c.id, name: c.name, status: c.status, createdAt: c.createdAt };
}

export function toPublicConnection(c: StoredConnection | null): ConnectionStatus | null {
  if (!c) return null;
  return {
    accountId: c.accountId,
    accountName: c.accountName,
    mode: c.mode,
    auth: c.auth,
    keyLast4: c.keyLast4,
    connectedAt: c.connectedAt,
  };
}

export interface Repository {
  ensureSchema(): Promise<void>;
  close(): Promise<void>;

  // Workspaces
  ensureWorkspace(workspaceId: string): Promise<void>;

  // Stripe connections (M9, AC7)
  getConnection(workspaceId: string): Promise<StoredConnection | null>;
  upsertConnection(conn: StoredConnection): Promise<void>;
  deleteConnection(workspaceId: string): Promise<void>;

  // Owlditor platform plan (M6, AC5)
  getPlan(workspaceId: string): Promise<StoredPlan>;
  upsertPlan(plan: StoredPlan): Promise<void>;
  findPlanByCustomerId(platformCustomerId: string): Promise<StoredPlan | null>;
  findPlanByCheckoutSessionId(checkoutSessionId: string): Promise<StoredPlan | null>;

  // Contracts (M1–M3, M7)
  createContract(input: {
    id: string;
    workspaceId: string;
    name: string;
    sourceText: string;
    status?: ContractStatus;
  }): Promise<StoredContract>;
  getContract(workspaceId: string, contractId: string): Promise<StoredContract | null>;
  listContracts(workspaceId: string): Promise<ContractSummary[]>;
  getLatestContractId(workspaceId: string): Promise<string | null>;
  updateContractExtraction(
    workspaceId: string,
    contractId: string,
    input: { name?: string; terms: Terms; status?: ContractStatus },
  ): Promise<StoredContract | null>;
  approveContractTerms(
    workspaceId: string,
    contractId: string,
    terms: Terms,
  ): Promise<StoredContract | null>;
  saveCompiledContract(
    workspaceId: string,
    contractId: string,
    input: { objects: CompiledObject[]; compileMeta: CompileMeta; typoInjected: boolean },
  ): Promise<StoredContract | null>;
  updateContractStatus(
    workspaceId: string,
    contractId: string,
    status: ContractStatus,
    firstInvoiceDate?: string | null,
  ): Promise<StoredContract | null>;

  // Owl Check runs (M4)
  createRun(run: StoredRun): Promise<void>;
  getRun(workspaceId: string, runId: string): Promise<StoredRun | null>;
  getLatestRunForContract(workspaceId: string, contractId: string): Promise<StoredRun | null>;
  updateRun(run: StoredRun): Promise<void>;

  // Webhook idempotency
  recordWebhookEventIfNew(eventId: string, eventType: string): Promise<boolean>;

  // Usage ingest (step 1): one row per batch, keyed by workspace + batch ID
  insertUsageBatchIfNew(batch: UsageBatch): Promise<boolean>;
  getUsageBatch(workspaceId: string, batchId: string): Promise<UsageBatch | null>;
  updateUsageBatch(workspaceId: string, batchId: string, patch: { status: UsageBatchStatus; error: string | null }): Promise<void>;

  // Exception queue (step 2): one row per failed renewal invoice, keyed by workspace + invoice ID
  insertExceptionIfNew(exception: ExceptionRecord): Promise<boolean>;
  listExceptions(workspaceId: string, contractId: string): Promise<ExceptionRecord[]>;
}

export type ExceptionRecord = {
  workspaceId: string;
  contractId: string;
  invoiceId: string;
  customerId: string;
  kind: "renewal_failed";
  status: "open";
  amountDue: number;
  currency: string;
  attemptCount: number;
  declineCode: string | null;
  failureMessage: string | null;
  detectedAt: string;
};

export type UsageBatchStatus = "pending" | "sent" | "failed";

export type UsageBatch = {
  workspaceId: string;
  batchId: string;
  contractId: string;
  customerId: string;
  units: number;
  status: UsageBatchStatus;
  error: string | null;
  createdAt: string;
  updatedAt: string;
};
