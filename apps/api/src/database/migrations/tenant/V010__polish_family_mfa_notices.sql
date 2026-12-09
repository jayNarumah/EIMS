-- Polish: family notices, MFA columns, CBT autosave index, notices permissions.

INSERT INTO permissions (code, description)
VALUES
  ('family.notices.view', 'View family notices'),
  ('family.notices.publish', 'Publish notices to family users'),
  ('auth.mfa.manage', 'Enroll or disable staff MFA')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN (
    'family.notices.view', 'family.notices.publish', 'auth.mfa.manage'
  )
ON CONFLICT DO NOTHING;

CREATE TABLE family_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES branches (id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  body_text TEXT NOT NULL,
  published_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX family_notices_published_idx ON family_notices (published_at DESC);

ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS mfa_secret TEXT,
  ADD COLUMN IF NOT EXISTS mfa_enrolled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS cbt_attempts_session_idx ON cbt_attempts (session_id);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'auth.mfa.optional', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'auth.mfa.optional' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'auth.login.rate_limit_per_minute', 'tenant', '20'::jsonb, 'number'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'auth.login.rate_limit_per_minute' AND scope_type = 'tenant' AND is_active
);
