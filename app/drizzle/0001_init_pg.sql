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
  typo_injected BOOLEAN NOT NULL DEFAULT FALSE,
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
