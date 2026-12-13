/**
 * B3 · SQLite Repository driver via better-sqlite3 + Drizzle (local dev default when DB_DRIVER=sqlite).
 * Node-only APIs stay strictly inside this driver module (AC8).
 */
import Database from "better-sqlite3";
import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { CompiledObject, ContractStatus } from "@/lib/api-types";
import type { Terms } from "@/lib/terms";
import { defaultPlan, mapConnection, mapContract, mapException, mapPlan, mapRun, mapUsageBatch } from "@/lib/db/mappers";
import type { CompileMeta, Repository, StoredConnection, StoredContract, StoredPlan, StoredRun } from "@/lib/db/repo";
import { contracts, exceptions, owlcheckRuns, owlditorPlans, stripeConnections, usageBatches, webhookEvents, workspaces } from "@/lib/db/schema-sqlite";
import { exceptionKey } from "@/lib/exceptions";
import { usageBatchKey } from "@/lib/usage";

const SQLITE_DDL = `
CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stripe_connections (
  workspace_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  account_name TEXT NOT NULL,
  mode TEXT NOT NULL,
  auth TEXT NOT NULL,
  secret_enc TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  connected_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS owlditor_plans (
  workspace_id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  plan_name TEXT,
  platform_customer_id TEXT,
  platform_subscription_id TEXT,
  checkout_session_id TEXT,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contracts (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  source_text TEXT NOT NULL,
  terms_json TEXT,
  objects_json TEXT NOT NULL,
  compile_meta_json TEXT,
  typo_injected INTEGER NOT NULL DEFAULT 0,
  first_invoice_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contracts_workspace ON contracts (workspace_id, created_at DESC);
CREATE TABLE IF NOT EXISTS owlcheck_runs (
  id TEXT PRIMARY KEY,
  contract_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL,
  status TEXT NOT NULL,
  run_state_json TEXT NOT NULL,
  runner_state_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_contract ON owlcheck_runs (workspace_id, contract_id, created_at DESC);
CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS usage_batches (
  key TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  units INTEGER NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS exceptions (
  key TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  contract_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  customer_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL,
  amount_due INTEGER NOT NULL,
  currency TEXT NOT NULL,
  attempt_count INTEGER NOT NULL,
  decline_code TEXT,
  failure_message TEXT,
  detected_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exceptions_contract ON exceptions (workspace_id, contract_id, detected_at DESC);
`;

export function createSqliteRepository(dbPath: string): Repository {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  const db = drizzle(sqlite);

  return {
    async ensureSchema() {
      sqlite.exec(SQLITE_DDL);
    },

    async close() {
      sqlite.close();
    },

    async ensureWorkspace(workspaceId) {
      await db
        .insert(workspaces)
        .values({ id: workspaceId, createdAt: new Date().toISOString() })
        .onConflictDoNothing();
    },

    async getConnection(workspaceId) {
      const rows = await db.select().from(stripeConnections).where(eq(stripeConnections.workspaceId, workspaceId)).limit(1);
      return rows[0] ? mapConnection(rows[0]) : null;
    },

    async upsertConnection(conn: StoredConnection) {
      await db
        .insert(stripeConnections)
        .values(conn)
        .onConflictDoUpdate({
          target: stripeConnections.workspaceId,
          set: {
            accountId: conn.accountId,
            accountName: conn.accountName,
            mode: conn.mode,
            auth: conn.auth,
            secretEnc: conn.secretEnc,
            keyLast4: conn.keyLast4,
            connectedAt: conn.connectedAt,
          },
        });
    },

    async deleteConnection(workspaceId) {
      await db.delete(stripeConnections).where(eq(stripeConnections.workspaceId, workspaceId));
    },

    async getPlan(workspaceId) {
      const rows = await db.select().from(owlditorPlans).where(eq(owlditorPlans.workspaceId, workspaceId)).limit(1);
      return rows[0] ? mapPlan(rows[0]) : defaultPlan(workspaceId);
    },

    async upsertPlan(plan: StoredPlan) {
      await db
        .insert(owlditorPlans)
        .values({
          workspaceId: plan.workspaceId,
          status: plan.status,
          planName: plan.planName ?? null,
          platformCustomerId: plan.platformCustomerId,
          platformSubscriptionId: plan.platformSubscriptionId,
          checkoutSessionId: plan.checkoutSessionId,
          updatedAt: plan.updatedAt,
        })
        .onConflictDoUpdate({
          target: owlditorPlans.workspaceId,
          set: {
            status: plan.status,
            planName: plan.planName ?? null,
            platformCustomerId: plan.platformCustomerId,
            platformSubscriptionId: plan.platformSubscriptionId,
            checkoutSessionId: plan.checkoutSessionId,
            updatedAt: plan.updatedAt,
          },
        });
    },

    async findPlanByCustomerId(platformCustomerId) {
      const rows = await db.select().from(owlditorPlans).where(eq(owlditorPlans.platformCustomerId, platformCustomerId)).limit(1);
      return rows[0] ? mapPlan(rows[0]) : null;
    },

    async findPlanByCheckoutSessionId(checkoutSessionId) {
      const rows = await db.select().from(owlditorPlans).where(eq(owlditorPlans.checkoutSessionId, checkoutSessionId)).limit(1);
      return rows[0] ? mapPlan(rows[0]) : null;
    },

    async createContract(input) {
      const now = new Date().toISOString();
      const row = {
        id: input.id,
        workspaceId: input.workspaceId,
        name: input.name,
        status: input.status ?? "uploaded",
        sourceText: input.sourceText,
        termsJson: null,
        objectsJson: "[]",
        compileMetaJson: null,
        typoInjected: false,
        firstInvoiceDate: null,
        createdAt: now,
        updatedAt: now,
      };
      await db.insert(contracts).values(row);
      return mapContract(row);
    },

    async getContract(workspaceId, contractId) {
      const rows = await db
        .select()
        .from(contracts)
        .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
        .limit(1);
      return rows[0] ? mapContract(rows[0]) : null;
    },

    async listContracts(workspaceId) {
      const rows = await db
        .select({
          id: contracts.id,
          name: contracts.name,
          status: contracts.status,
          createdAt: contracts.createdAt,
        })
        .from(contracts)
        .where(eq(contracts.workspaceId, workspaceId))
        .orderBy(desc(contracts.updatedAt), desc(contracts.createdAt));
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status as ContractStatus,
        createdAt: r.createdAt,
      }));
    },

    async getLatestContractId(workspaceId) {
      const rows = await db
        .select({ id: contracts.id })
        .from(contracts)
        .where(eq(contracts.workspaceId, workspaceId))
        .orderBy(desc(contracts.createdAt))
        .limit(1);
      return rows[0]?.id ?? null;
    },

    async updateContractExtraction(workspaceId, contractId, input) {
      const now = new Date().toISOString();
      const existing = await this.getContract(workspaceId, contractId);
      if (!existing) return null;
      await db
        .update(contracts)
        .set({
          name: input.name ?? existing.name,
          termsJson: JSON.stringify(input.terms),
          status: input.status ?? "extracted",
          updatedAt: now,
        })
        .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)));
      return this.getContract(workspaceId, contractId);
    },

    async approveContractTerms(workspaceId, contractId, terms: Terms) {
      const now = new Date().toISOString();
      const res = await db
        .update(contracts)
        .set({
          name: `${terms.contractId} · ${terms.customer.legalName}`,
          termsJson: JSON.stringify(terms),
          status: "approved",
          objectsJson: "[]",
          compileMetaJson: null,
          typoInjected: false,
          updatedAt: now,
        })
        .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
        .returning();
      return res[0] ? mapContract(res[0]) : null;
    },

    async saveCompiledContract(workspaceId, contractId, input: { objects: CompiledObject[]; compileMeta: CompileMeta; typoInjected: boolean }) {
      const now = new Date().toISOString();
      const res = await db
        .update(contracts)
        .set({
          status: "compiled",
          objectsJson: JSON.stringify(input.objects),
          compileMetaJson: JSON.stringify(input.compileMeta),
          typoInjected: input.typoInjected,
          updatedAt: now,
        })
        .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
        .returning();
      return res[0] ? mapContract(res[0]) : null;
    },

    async updateContractStatus(workspaceId, contractId, status: ContractStatus, firstInvoiceDate?: string | null) {
      const now = new Date().toISOString();
      const setData: { status: string; updatedAt: string; firstInvoiceDate?: string | null } = { status, updatedAt: now };
      if (firstInvoiceDate !== undefined) setData.firstInvoiceDate = firstInvoiceDate;
      const res = await db
        .update(contracts)
        .set(setData)
        .where(and(eq(contracts.workspaceId, workspaceId), eq(contracts.id, contractId)))
        .returning();
      return res[0] ? mapContract(res[0]) : null;
    },

    async createRun(run: StoredRun) {
      await db.insert(owlcheckRuns).values({
        id: run.runId,
        contractId: run.contractId,
        workspaceId: run.workspaceId,
        status: run.status,
        runStateJson: JSON.stringify(run.runState),
        runnerStateJson: JSON.stringify(run.runnerState),
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
      });
    },

    async getRun(workspaceId, runId) {
      const rows = await db
        .select()
        .from(owlcheckRuns)
        .where(and(eq(owlcheckRuns.workspaceId, workspaceId), eq(owlcheckRuns.id, runId)))
        .limit(1);
      return rows[0] ? mapRun(rows[0]) : null;
    },

    async getLatestRunForContract(workspaceId, contractId) {
      const rows = await db
        .select()
        .from(owlcheckRuns)
        .where(and(eq(owlcheckRuns.workspaceId, workspaceId), eq(owlcheckRuns.contractId, contractId)))
        .orderBy(desc(owlcheckRuns.createdAt))
        .limit(1);
      return rows[0] ? mapRun(rows[0]) : null;
    },

    async updateRun(run: StoredRun) {
      await db
        .update(owlcheckRuns)
        .set({
          status: run.status,
          runStateJson: JSON.stringify(run.runState),
          runnerStateJson: JSON.stringify(run.runnerState),
          updatedAt: run.updatedAt,
        })
        .where(and(eq(owlcheckRuns.workspaceId, run.workspaceId), eq(owlcheckRuns.id, run.runId)));
    },

    async recordWebhookEventIfNew(eventId, eventType) {
      const inserted = await db
        .insert(webhookEvents)
        .values({ eventId, eventType, processedAt: new Date().toISOString() })
        .onConflictDoNothing()
        .returning({ eventId: webhookEvents.eventId });
      return inserted.length > 0;
    },

    async insertUsageBatchIfNew(batch) {
      const inserted = await db
        .insert(usageBatches)
        .values({
          key: usageBatchKey(batch.workspaceId, batch.batchId),
          workspaceId: batch.workspaceId,
          batchId: batch.batchId,
          contractId: batch.contractId,
          customerId: batch.customerId,
          units: batch.units,
          status: batch.status,
          error: batch.error,
          createdAt: batch.createdAt,
          updatedAt: batch.updatedAt,
        })
        .onConflictDoNothing()
        .returning({ key: usageBatches.key });
      return inserted.length > 0;
    },

    async getUsageBatch(workspaceId, batchId) {
      const rows = await db
        .select()
        .from(usageBatches)
        .where(eq(usageBatches.key, usageBatchKey(workspaceId, batchId)))
        .limit(1);
      return rows[0] ? mapUsageBatch(rows[0]) : null;
    },

    async updateUsageBatch(workspaceId, batchId, patch) {
      await db
        .update(usageBatches)
        .set({ status: patch.status, error: patch.error, updatedAt: new Date().toISOString() })
        .where(eq(usageBatches.key, usageBatchKey(workspaceId, batchId)));
    },

    async insertExceptionIfNew(exception) {
      const inserted = await db
        .insert(exceptions)
        .values({
          key: exceptionKey(exception.workspaceId, exception.invoiceId),
          workspaceId: exception.workspaceId,
          contractId: exception.contractId,
          invoiceId: exception.invoiceId,
          customerId: exception.customerId,
          kind: exception.kind,
          status: exception.status,
          amountDue: exception.amountDue,
          currency: exception.currency,
          attemptCount: exception.attemptCount,
          declineCode: exception.declineCode,
          failureMessage: exception.failureMessage,
          detectedAt: exception.detectedAt,
        })
        .onConflictDoNothing()
        .returning({ key: exceptions.key });
      return inserted.length > 0;
    },

    async listExceptions(workspaceId, contractId) {
      const rows = await db
        .select()
        .from(exceptions)
        .where(and(eq(exceptions.workspaceId, workspaceId), eq(exceptions.contractId, contractId)))
        .orderBy(desc(exceptions.detectedAt));
      return rows.map(mapException);
    },
  };
}
