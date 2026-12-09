-- Domain verification challenges + provisioning job retry metadata.

ALTER TABLE tenant_domains
  ADD COLUMN IF NOT EXISTS verification_token VARCHAR(128),
  ADD COLUMN IF NOT EXISTS verification_method VARCHAR(32) NOT NULL DEFAULT 'dns_txt',
  ADD COLUMN IF NOT EXISTS last_checked_at TIMESTAMPTZ;

ALTER TABLE provisioning_jobs
  ADD COLUMN IF NOT EXISTS attempt_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'provisioning_jobs_state_chk'
  ) THEN
    ALTER TABLE provisioning_jobs
      ADD CONSTRAINT provisioning_jobs_state_chk
      CHECK (state IN ('queued', 'running', 'succeeded', 'failed'));
  END IF;
END $$;
