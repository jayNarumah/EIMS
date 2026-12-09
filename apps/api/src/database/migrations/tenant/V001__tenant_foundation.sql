CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(128) NOT NULL,
  scope_type VARCHAR(32) NOT NULL DEFAULT 'tenant',
  scope_id UUID,
  value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  value_type VARCHAR(32) NOT NULL DEFAULT 'object',
  schema_version INT NOT NULL DEFAULT 1,
  revision INT NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID
);

CREATE UNIQUE INDEX settings_active_key_scope
  ON settings (key, scope_type, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'))
  WHERE is_active;

CREATE TABLE settings_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_id UUID NOT NULL REFERENCES settings (id) ON DELETE CASCADE,
  revision INT NOT NULL,
  old_value_json JSONB,
  new_value_json JSONB NOT NULL,
  actor_id UUID,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(128) NOT NULL UNIQUE,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(128) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE role_permissions (
  role_id UUID NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID,
  scope VARCHAR(64),
  action VARCHAR(128) NOT NULL,
  resource VARCHAR(128),
  correlation_id VARCHAR(64),
  payload_redacted JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.theme', 'tenant', '{"deepGreen":"#123D36","green":"#27846B","gold":"#C9A15D","light":"#F4F7F6"}'::jsonb, 'object'
WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'branding.theme' AND scope_type = 'tenant' AND is_active);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'modules.islamiyyah.enabled', 'tenant', 'false'::jsonb, 'boolean'
WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'modules.islamiyyah.enabled' AND scope_type = 'tenant' AND is_active);

INSERT INTO permissions (code, description)
VALUES
  ('organization.branches.create', 'Create branches'),
  ('settings.values.update', 'Update settings'),
  ('attendance.records.view', 'View attendance records')
ON CONFLICT (code) DO NOTHING;

INSERT INTO roles (code, name)
VALUES
  ('school_super_admin', 'School Super Admin'),
  ('branch_admin', 'Branch Admin')
ON CONFLICT (code) DO NOTHING;
