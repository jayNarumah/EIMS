-- Platform identity, sessions, RBAC, settings, and audit for landlord control plane.

CREATE TABLE platform_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(320) NOT NULL UNIQUE,
  display_name VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT platform_users_status_chk CHECK (status IN ('active', 'disabled'))
);

CREATE TABLE platform_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES platform_users (id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT,
  ip INET
);

CREATE INDEX platform_sessions_user_idx ON platform_sessions (user_id);
CREATE INDEX platform_sessions_active_idx ON platform_sessions (token_hash)
  WHERE revoked_at IS NULL;

CREATE TABLE platform_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(128) NOT NULL UNIQUE,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE platform_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(128) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE platform_role_permissions (
  role_id UUID NOT NULL REFERENCES platform_roles (id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES platform_permissions (id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE platform_user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES platform_users (id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES platform_roles (id) ON DELETE CASCADE,
  scope_type VARCHAR(32) NOT NULL DEFAULT 'institution',
  scope_id UUID,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_to TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX platform_user_roles_unique
  ON platform_user_roles (
    user_id,
    role_id,
    scope_type,
    COALESCE(scope_id, '00000000-0000-0000-0000-000000000000')
  );

CREATE TABLE platform_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key VARCHAR(128) NOT NULL,
  scope_type VARCHAR(32) NOT NULL DEFAULT 'platform',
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
  created_by UUID REFERENCES platform_users (id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES platform_users (id)
);

CREATE UNIQUE INDEX platform_settings_active_key_scope
  ON platform_settings (key, scope_type, COALESCE(scope_id, '00000000-0000-0000-0000-000000000000'))
  WHERE is_active;

CREATE TABLE platform_settings_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_id UUID NOT NULL REFERENCES platform_settings (id) ON DELETE CASCADE,
  revision INT NOT NULL,
  old_value_json JSONB,
  new_value_json JSONB NOT NULL,
  actor_id UUID REFERENCES platform_users (id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE platform_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES platform_users (id),
  action VARCHAR(128) NOT NULL,
  resource_type VARCHAR(64),
  resource_id VARCHAR(128),
  correlation_id VARCHAR(64),
  payload_redacted JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX platform_audit_logs_created_idx ON platform_audit_logs (created_at DESC);

INSERT INTO platform_permissions (code, description)
VALUES
  ('platform.tenants.view', 'View tenants'),
  ('platform.tenants.create', 'Provision tenants'),
  ('platform.tenants.lifecycle', 'Suspend, restore, or archive tenants'),
  ('platform.domains.manage', 'Manage tenant domains'),
  ('platform.settings.view', 'View platform settings'),
  ('platform.settings.update', 'Update platform settings'),
  ('platform.audit.view', 'View platform audit logs')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_roles (code, name)
VALUES
  ('platform_owner', 'Platform Owner'),
  ('platform_support', 'Platform Support')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
CROSS JOIN platform_permissions p
WHERE r.code = 'platform_owner'
ON CONFLICT DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
INNER JOIN platform_permissions p ON p.code IN (
  'platform.tenants.view',
  'platform.domains.manage',
  'platform.settings.view',
  'platform.audit.view'
)
WHERE r.code = 'platform_support'
ON CONFLICT DO NOTHING;

INSERT INTO plan_entitlements (plan_id, feature_key, limit_value)
SELECT p.id, e.feature_key, e.limit_value
FROM plans p
CROSS JOIN (
  VALUES
    ('modules.core', NULL::int),
    ('limits.students', 500),
    ('limits.staff', 50),
    ('limits.branches', 1),
    ('limits.storage_mb', 5120)
) AS e(feature_key, limit_value)
WHERE p.code = 'starter'
ON CONFLICT (plan_id, feature_key) DO NOTHING;

INSERT INTO plan_entitlements (plan_id, feature_key, limit_value)
SELECT p.id, e.feature_key, e.limit_value
FROM plans p
CROSS JOIN (
  VALUES
    ('modules.core', NULL::int),
    ('limits.students', 5000),
    ('limits.staff', 500),
    ('limits.branches', 10),
    ('limits.storage_mb', 51200)
) AS e(feature_key, limit_value)
WHERE p.code = 'professional'
ON CONFLICT (plan_id, feature_key) DO NOTHING;

INSERT INTO plan_entitlements (plan_id, feature_key, limit_value)
SELECT p.id, e.feature_key, e.limit_value
FROM plans p
CROSS JOIN (
  VALUES
    ('modules.core', NULL::int),
    ('limits.students', NULL::int),
    ('limits.staff', NULL::int),
    ('limits.branches', NULL::int),
    ('limits.storage_mb', NULL::int)
) AS e(feature_key, limit_value)
WHERE p.code IN ('enterprise', 'pay_once')
ON CONFLICT (plan_id, feature_key) DO NOTHING;

INSERT INTO platform_settings (key, scope_type, value_json, value_type)
SELECT 'platform.branding', 'platform', '{"product":"Plentywise","deepGreen":"#0B4D38","green":"#12785A"}'::jsonb, 'object'
WHERE NOT EXISTS (
  SELECT 1 FROM platform_settings
  WHERE key = 'platform.branding' AND scope_type = 'platform' AND is_active
);

INSERT INTO platform_settings (key, scope_type, value_json, value_type)
SELECT 'platform.support.email', 'platform', '"support@plentywise.local"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM platform_settings
  WHERE key = 'platform.support.email' AND scope_type = 'platform' AND is_active
);
