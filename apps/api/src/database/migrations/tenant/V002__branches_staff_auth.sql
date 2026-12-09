-- Branches + staff authentication for tenant operational DB (Phase 2/3 foundation).

CREATE TABLE branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  address_line TEXT,
  city VARCHAR(128),
  state_code VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT branches_status_chk CHECK (status IN ('active', 'inactive', 'archived')),
  CONSTRAINT branches_code_unique UNIQUE (code)
);

CREATE TABLE staff_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(320) NOT NULL UNIQUE,
  display_name VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT staff_users_status_chk CHECK (status IN ('active', 'disabled'))
);

CREATE TABLE staff_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT,
  ip INET
);

CREATE INDEX staff_sessions_user_idx ON staff_sessions (user_id);

CREATE TABLE staff_user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  scope_type VARCHAR(32) NOT NULL DEFAULT 'institution',
  scope_id UUID,
  valid_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_to TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX staff_user_roles_unique
  ON staff_user_roles (
    user_id,
    role_id,
    scope_type,
    COALESCE(scope_id, '00000000-0000-0000-0000-000000000000')
  );

INSERT INTO permissions (code, description)
VALUES
  ('organization.branches.view', 'View branches'),
  ('organization.branches.create', 'Create branches'),
  ('organization.branches.update', 'Update branches'),
  ('settings.values.view', 'View settings'),
  ('settings.values.update', 'Update settings')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN (
    'organization.branches.view',
    'organization.branches.create',
    'organization.branches.update',
    'settings.values.view',
    'settings.values.update',
    'attendance.records.view'
  )
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p ON p.code IN (
  'organization.branches.view',
  'settings.values.view',
  'attendance.records.view'
)
WHERE r.code = 'branch_admin'
ON CONFLICT DO NOTHING;

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'organization.default_branch_required', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'organization.default_branch_required' AND scope_type = 'tenant' AND is_active
);
