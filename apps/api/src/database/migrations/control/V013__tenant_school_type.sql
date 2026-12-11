-- School ownership / type for landlord directory and oversight rollups.

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS school_type VARCHAR(32) NOT NULL DEFAULT 'government';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tenants_school_type_chk'
  ) THEN
    ALTER TABLE tenants
      ADD CONSTRAINT tenants_school_type_chk
      CHECK (
        school_type IN (
          'government',
          'private',
          'faith_based',
          'community',
          'other'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS tenants_school_type_idx ON tenants (school_type);

-- Demo Gusau Model is a government school when present.
UPDATE tenants
SET school_type = 'government', updated_at = NOW()
WHERE slug = 'gusau-model'
  AND school_type IS DISTINCT FROM 'government';
