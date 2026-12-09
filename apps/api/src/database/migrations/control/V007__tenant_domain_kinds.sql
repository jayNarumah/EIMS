-- Distinguish platform-managed tenant subdomains from verified custom domains.

ALTER TABLE tenant_domains
  ADD COLUMN IF NOT EXISTS kind VARCHAR(16) NOT NULL DEFAULT 'custom';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tenant_domains_kind_chk'
  ) THEN
    ALTER TABLE tenant_domains
      ADD CONSTRAINT tenant_domains_kind_chk
      CHECK (kind IN ('subdomain', 'custom'));
  END IF;
END $$;

-- Existing primary hostnames that match {slug}.{TENANT_BASE_DOMAIN} become subdomain rows.
-- Default base used for backfill: school.plentywise.local (override via app seeder/env going forward).
UPDATE tenant_domains d
SET kind = 'subdomain'
FROM tenants t
WHERE d.tenant_id = t.id
  AND d.hostname = t.slug || '.school.plentywise.local';

CREATE UNIQUE INDEX IF NOT EXISTS tenant_domains_one_subdomain
  ON tenant_domains (tenant_id)
  WHERE kind = 'subdomain';
