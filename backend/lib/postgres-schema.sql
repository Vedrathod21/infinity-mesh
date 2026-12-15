-- Infinity Mesh (Cloud Dynasty) — PostgreSQL Reference Schema
-- Target for external multi-coordinator scaling when STORAGE_DRIVER=postgres

CREATE TABLE IF NOT EXISTS volunteer_nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'online',
  capabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  credits INTEGER NOT NULL DEFAULT 0,
  reputation_score INTEGER NOT NULL DEFAULT 50,
  success_count INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  total_compute_ms BIGINT NOT NULL DEFAULT 0,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS compute_jobs (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES compute_jobs(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  priority SMALLINT NOT NULL DEFAULT 1,
  quorum SMALLINT NOT NULL DEFAULT 1,
  max_retries SMALLINT NOT NULL DEFAULT 2,
  attempt SMALLINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  assigned_node TEXT REFERENCES volunteer_nodes(id) ON DELETE SET NULL,
  progress SMALLINT NOT NULL DEFAULT 0,
  compute_ms INTEGER NOT NULL DEFAULT 0,
  credits_awarded INTEGER NOT NULL DEFAULT 0,
  webhook_url TEXT,
  webhook_status JSONB,
  quorum_consensus JSONB,
  result JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS quorum_submissions (
  id BIGSERIAL PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES compute_jobs(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL REFERENCES volunteer_nodes(id) ON DELETE CASCADE,
  fingerprint TEXT NOT NULL,
  compute_ms INTEGER NOT NULL DEFAULT 0,
  credits_awarded INTEGER NOT NULL DEFAULT 0,
  result JSONB,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (job_id, node_id)
);

CREATE TABLE IF NOT EXISTS api_keys (
  key_hash TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  severity TEXT NOT NULL,
  action TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_priority ON compute_jobs (status, priority DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_nodes_status_last_seen ON volunteer_nodes (status, last_seen DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_log (created_at DESC);
