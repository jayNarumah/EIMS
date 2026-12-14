-- AUTH-04b platform MFA + vault backend setting.

ALTER TABLE platform_users
  ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS mfa_secret TEXT,
  ADD COLUMN IF NOT EXISTS mfa_enrolled_at TIMESTAMPTZ;

INSERT INTO platform_settings (key, scope_type, value_json, value_type)
SELECT 'auth.mfa.required', 'platform', 'false'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM platform_settings
  WHERE key = 'auth.mfa.required' AND scope_type = 'platform' AND is_active
);

INSERT INTO platform_settings (key, scope_type, value_json, value_type)
SELECT 'secrets.vault.backend', 'platform', '"file"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM platform_settings
  WHERE key = 'secrets.vault.backend' AND scope_type = 'platform' AND is_active
);

INSERT INTO platform_permissions (code, description)
VALUES
  ('platform.auth.mfa.manage', 'Enroll and manage platform MFA'),
  ('platform.secrets.manage', 'Manage secret vault backend settings')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
CROSS JOIN platform_permissions p
WHERE r.code = 'platform_admin'
  AND p.code IN ('platform.auth.mfa.manage', 'platform.secrets.manage')
ON CONFLICT DO NOTHING;
