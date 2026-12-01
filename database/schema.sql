-- Initial logical schema reference. Apply via EF Core migrations in the ASP.NET project
-- for the actual application. Amounts use NUMERIC(18,2); timestamps are UTC.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL CHECK (role IN ('ADMIN','ANALYST')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_reference VARCHAR(100) NOT NULL UNIQUE,
  source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('INTERNAL','EXTERNAL')),
  file_name VARCHAR(255) NOT NULL,
  file_path TEXT NOT NULL,
  file_hash VARCHAR(128) NOT NULL,
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  rejected_rows INTEGER NOT NULL DEFAULT 0,
  duplicate_rows INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL,
  uploaded_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id UUID NOT NULL REFERENCES import_batches(id),
  source_row_number INTEGER NOT NULL,
  transaction_reference VARCHAR(150) NOT NULL,
  external_reference VARCHAR(150),
  transaction_date TIMESTAMPTZ NOT NULL,
  amount NUMERIC(18,2) NOT NULL,
  currency CHAR(3) NOT NULL,
  transaction_type VARCHAR(50),
  source_type VARCHAR(20) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  raw_data JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(import_batch_id, source_row_number)
);

CREATE TABLE IF NOT EXISTS import_row_errors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_batch_id UUID NOT NULL REFERENCES import_batches(id),
  row_number INTEGER NOT NULL,
  field_name VARCHAR(100),
  error_code VARCHAR(60) NOT NULL,
  error_message TEXT NOT NULL,
  raw_row JSONB
);

CREATE TABLE IF NOT EXISTS reconciliation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  internal_batch_id UUID NOT NULL REFERENCES import_batches(id),
  external_batch_id UUID NOT NULL REFERENCES import_batches(id),
  status VARCHAR(30) NOT NULL,
  total_internal INTEGER NOT NULL DEFAULT 0,
  total_external INTEGER NOT NULL DEFAULT 0,
  matched_count INTEGER NOT NULL DEFAULT 0,
  exception_count INTEGER NOT NULL DEFAULT 0,
  started_by UUID NOT NULL REFERENCES users(id),
  rule_version VARCHAR(40) NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  failure_code VARCHAR(60),
  failure_message TEXT,
  CHECK (internal_batch_id <> external_batch_id)
);

CREATE TABLE IF NOT EXISTS reconciliation_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_run_id UUID NOT NULL REFERENCES reconciliation_runs(id),
  match_type VARCHAR(30) NOT NULL CHECK (match_type IN ('EXACT','AGGREGATE')),
  confidence NUMERIC(5,2),
  evidence JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reconciliation_match_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_match_id UUID NOT NULL REFERENCES reconciliation_matches(id),
  transaction_id UUID NOT NULL REFERENCES transactions(id),
  side VARCHAR(10) NOT NULL CHECK (side IN ('INTERNAL','EXTERNAL')),
  amount_applied NUMERIC(18,2) NOT NULL CHECK (amount_applied > 0),
  UNIQUE(reconciliation_match_id, transaction_id)
);

CREATE TABLE IF NOT EXISTS exceptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reconciliation_run_id UUID NOT NULL REFERENCES reconciliation_runs(id),
  internal_transaction_id UUID REFERENCES transactions(id),
  external_transaction_id UUID REFERENCES transactions(id),
  exception_type VARCHAR(50) NOT NULL,
  severity VARCHAR(20) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'OPEN',
  expected_amount NUMERIC(18,2),
  actual_amount NUMERIC(18,2),
  discrepancy_amount NUMERIC(18,2),
  assigned_to UUID REFERENCES users(id),
  resolution_category VARCHAR(60),
  resolution_explanation TEXT,
  resolved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS investigation_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exception_id UUID NOT NULL REFERENCES exceptions(id),
  user_id UUID NOT NULL REFERENCES users(id),
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exception_id UUID NOT NULL REFERENCES exceptions(id),
  analysis_type VARCHAR(30) NOT NULL,
  model_name VARCHAR(100),
  model_version VARCHAR(100),
  result JSONB,
  status VARCHAR(30) NOT NULL,
  failure_code VARCHAR(60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(100) NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}',
  correlation_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type VARCHAR(80) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at TIMESTAMPTZ,
  locked_by VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS ix_transactions_reference ON transactions(transaction_reference);
CREATE INDEX IF NOT EXISTS ix_transactions_external_reference ON transactions(external_reference);
CREATE INDEX IF NOT EXISTS ix_transactions_date ON transactions(transaction_date);
CREATE INDEX IF NOT EXISTS ix_exceptions_status_severity ON exceptions(status, severity);
CREATE INDEX IF NOT EXISTS ix_exceptions_assigned_status ON exceptions(assigned_to, status);
CREATE INDEX IF NOT EXISTS ix_jobs_claim ON background_jobs(status, available_at, created_at);
