-- SSL certificate metadata on domains + impersonation permission.

ALTER TABLE tenant_domains
  ADD COLUMN IF NOT EXISTS ssl_status VARCHAR(32) NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS ssl_issued_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ssl_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ssl_cert_path TEXT,
  ADD COLUMN IF NOT EXISTS ssl_key_path TEXT,
  ADD COLUMN IF NOT EXISTS ssl_provider VARCHAR(32),
  ADD COLUMN IF NOT EXISTS ssl_error TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tenant_domains_ssl_status_chk'
  ) THEN
    ALTER TABLE tenant_domains
      ADD CONSTRAINT tenant_domains_ssl_status_chk
      CHECK (ssl_status IN ('none', 'pending', 'issued', 'failed', 'expired'));
  END IF;
END $$;

INSERT INTO platform_permissions (code, description)
VALUES
  ('platform.tenants.impersonate', 'Impersonate tenant staff for support'),
  ('platform.domains.ssl', 'Issue SSL certificates for verified domains')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
CROSS JOIN platform_permissions p
WHERE r.code = 'platform_owner'
  AND p.code IN ('platform.tenants.impersonate', 'platform.domains.ssl')
ON CONFLICT DO NOTHING;

CREATE TABLE platform_impersonation_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform_user_id UUID NOT NULL REFERENCES platform_users (id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL,
  reason TEXT NOT NULL,
  access_token_hash VARCHAR(128) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX platform_impersonation_token_idx
  ON platform_impersonation_sessions (access_token_hash)
  WHERE revoked_at IS NULL;
