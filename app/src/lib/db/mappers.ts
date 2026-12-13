/**
 * B3 · Shared row-to-domain mappers for Postgres and SQLite drivers (no duplication).
 */
import type { CompiledObject, ConnectionStatus, ContractStatus, PlanStatus, RunStatus } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import type { CompileMeta, ExceptionRecord, RunnerInternalState, StoredConnection, StoredContract, StoredPlan, StoredRun, UsageBatch, UsageBatchStatus } from "@/lib/db/repo";

/** Row → domain for exceptions (shared by both drivers). */
export function mapException(row: {
  workspaceId: string;
  contractId: string;
  invoiceId: string;
  customerId: string;
  kind: string;
  status: string;
  amountDue: number;
  currency: string;
  attemptCount: number;
  declineCode: string | null;
  failureMessage: string | null;
  detectedAt: string;
}): ExceptionRecord {
  return {
    workspaceId: row.workspaceId,
    contractId: row.contractId,
    invoiceId: row.invoiceId,
    customerId: row.customerId,
    kind: row.kind as ExceptionRecord["kind"],
    status: row.status as ExceptionRecord["status"],
    amountDue: row.amountDue,
    currency: row.currency,
    attemptCount: row.attemptCount,
    declineCode: row.declineCode,
    failureMessage: row.failureMessage,
    detectedAt: row.detectedAt,
  };
}

/** Row → domain for usage batches (shared by both drivers). */
export function mapUsageBatch(row: {
  workspaceId: string;
  batchId: string;
  contractId: string;
  customerId: string;
  units: number;
  status: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}): UsageBatch {
  return {
    workspaceId: row.workspaceId,
    batchId: row.batchId,
    contractId: row.contractId,
    customerId: row.customerId,
    units: row.units,
    status: row.status as UsageBatchStatus,
    error: row.error,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export type RawConnectionRow = {
  workspaceId: string;
  accountId: string;
  accountName: string;
  mode: string;
  auth: string;
  secretEnc: string;
  keyLast4: string;
  connectedAt: string;
};

export type RawPlanRow = {
  workspaceId: string;
  status: string;
  planName: string | null;
  platformCustomerId: string | null;
  platformSubscriptionId: string | null;
  checkoutSessionId: string | null;
  updatedAt: string;
};

export type RawContractRow = {
  id: string;
  workspaceId: string;
  name: string;
  status: string;
  sourceText: string;
  termsJson: string | null;
  objectsJson: string;
  compileMetaJson: string | null;
  typoInjected: boolean;
  firstInvoiceDate: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RawRunRow = {
  id: string;
  contractId: string;
  workspaceId: string;
  status: string;
  runStateJson: string;
  runnerStateJson: string;
  createdAt: string;
  updatedAt: string;
};

export function mapConnection(row: RawConnectionRow): StoredConnection {
  return {
    workspaceId: row.workspaceId,
    accountId: row.accountId,
    accountName: row.accountName,
    mode: row.mode as ConnectionStatus["mode"],
    auth: row.auth as ConnectionStatus["auth"],
    secretEnc: row.secretEnc,
    keyLast4: row.keyLast4,
    connectedAt: row.connectedAt,
  };
}

export function defaultPlan(workspaceId: string): StoredPlan {
  return {
    workspaceId,
    status: "none",
    planName: undefined,
    platformCustomerId: null,
    platformSubscriptionId: null,
    checkoutSessionId: null,
    updatedAt: new Date(0).toISOString(),
  };
}

export function mapPlan(row: RawPlanRow): StoredPlan {
  return {
    workspaceId: row.workspaceId,
    status: row.status as PlanStatus["status"],
    planName: row.planName ?? undefined,
    platformCustomerId: row.platformCustomerId,
    platformSubscriptionId: row.platformSubscriptionId,
    checkoutSessionId: row.checkoutSessionId,
    updatedAt: row.updatedAt,
  };
}

export function mapContract(row: RawContractRow): StoredContract {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    status: row.status as ContractStatus,
    sourceText: row.sourceText,
    terms: row.termsJson ? (JSON.parse(row.termsJson) as Terms) : null,
    objects: JSON.parse(row.objectsJson) as CompiledObject[],
    compileMeta: row.compileMetaJson ? (JSON.parse(row.compileMetaJson) as CompileMeta) : null,
    typoInjected: Boolean(row.typoInjected),
    firstInvoiceDate: row.firstInvoiceDate,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function mapRun(row: RawRunRow): StoredRun {
  return {
    runId: row.id,
    contractId: row.contractId,
    workspaceId: row.workspaceId,
    status: row.status as RunStatus,
    runState: JSON.parse(row.runStateJson),
    runnerState: JSON.parse(row.runnerStateJson) as RunnerInternalState,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
