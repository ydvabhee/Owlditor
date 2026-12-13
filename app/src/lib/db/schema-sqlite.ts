/**
 * B3 · Drizzle SQLite / D1 schema (owner: agent 002 · D7, AC8).
 */
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
});

export const stripeConnections = sqliteTable("stripe_connections", {
  workspaceId: text("workspace_id").primaryKey(),
  accountId: text("account_id").notNull(),
  accountName: text("account_name").notNull(),
  mode: text("mode").notNull(),
  auth: text("auth").notNull(),
  secretEnc: text("secret_enc").notNull(),
  keyLast4: text("key_last4").notNull(),
  connectedAt: text("connected_at").notNull(),
});

export const owlditorPlans = sqliteTable("owlditor_plans", {
  workspaceId: text("workspace_id").primaryKey(),
  status: text("status").notNull(),
  planName: text("plan_name"),
  platformCustomerId: text("platform_customer_id"),
  platformSubscriptionId: text("platform_subscription_id"),
  checkoutSessionId: text("checkout_session_id"),
  updatedAt: text("updated_at").notNull(),
});

export const contracts = sqliteTable("contracts", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  name: text("name").notNull(),
  status: text("status").notNull(),
  sourceText: text("source_text").notNull(),
  termsJson: text("terms_json"),
  objectsJson: text("objects_json").notNull(),
  compileMetaJson: text("compile_meta_json"),
  typoInjected: integer("typo_injected", { mode: "boolean" }).notNull().default(false),
  firstInvoiceDate: text("first_invoice_date"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const owlcheckRuns = sqliteTable("owlcheck_runs", {
  id: text("id").primaryKey(),
  contractId: text("contract_id").notNull(),
  workspaceId: text("workspace_id").notNull(),
  status: text("status").notNull(),
  runStateJson: text("run_state_json").notNull(),
  runnerStateJson: text("runner_state_json").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const webhookEvents = sqliteTable("webhook_events", {
  eventId: text("event_id").primaryKey(),
  eventType: text("event_type").notNull(),
  processedAt: text("processed_at").notNull(),
});

export const usageBatches = sqliteTable("usage_batches", {
  key: text("key").primaryKey(), // `${workspaceId}:${batchId}`
  workspaceId: text("workspace_id").notNull(),
  batchId: text("batch_id").notNull(),
  contractId: text("contract_id").notNull(),
  customerId: text("customer_id").notNull(),
  units: integer("units").notNull(),
  status: text("status").notNull(),
  error: text("error"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const exceptions = sqliteTable("exceptions", {
  key: text("key").primaryKey(), // `${workspaceId}:${invoiceId}`
  workspaceId: text("workspace_id").notNull(),
  contractId: text("contract_id").notNull(),
  invoiceId: text("invoice_id").notNull(),
  customerId: text("customer_id").notNull(),
  kind: text("kind").notNull(),
  status: text("status").notNull(),
  amountDue: integer("amount_due").notNull(),
  currency: text("currency").notNull(),
  attemptCount: integer("attempt_count").notNull(),
  declineCode: text("decline_code"),
  failureMessage: text("failure_message"),
  detectedAt: text("detected_at").notNull(),
});
