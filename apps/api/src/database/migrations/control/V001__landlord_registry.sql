CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'requested',
  plan_code VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tenants_status_chk CHECK (
    status IN ('requested', 'provisioning', 'validating', 'active', 'failed', 'suspended', 'archived')
  )
);

CREATE TABLE tenant_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  hostname VARCHAR(255) NOT NULL UNIQUE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX tenant_domains_one_primary
  ON tenant_domains (tenant_id)
  WHERE is_primary;

CREATE TABLE tenant_database_registry (
  tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
  db_name VARCHAR(128) NOT NULL UNIQUE,
  db_host VARCHAR(255) NOT NULL,
  db_port INT NOT NULL DEFAULT 5432,
  db_username VARCHAR(128) NOT NULL,
  secret_ref VARCHAR(255) NOT NULL,
  schema_version VARCHAR(64),
  state VARCHAR(32) NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(128) NOT NULL,
  commercial_model VARCHAR(32) NOT NULL DEFAULT 'saas',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE plan_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES plans (id) ON DELETE CASCADE,
  feature_key VARCHAR(128) NOT NULL,
  limit_value INT,
  UNIQUE (plan_id, feature_key)
);

CREATE TABLE subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  plan_code VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE provisioning_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  operation_key VARCHAR(128) NOT NULL,
  state VARCHAR(32) NOT NULL DEFAULT 'queued',
  error_code VARCHAR(64),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, operation_key)
);

INSERT INTO plans (code, name, commercial_model)
VALUES
  ('starter', 'SaaS Starter', 'saas'),
  ('professional', 'SaaS Professional', 'saas'),
  ('enterprise', 'SaaS Enterprise', 'saas'),
  ('pay_once', 'Pay Once', 'perpetual')
ON CONFLICT (code) DO NOTHING;
