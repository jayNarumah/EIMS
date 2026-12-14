-- Persist agency / programme contact details collected at onboarding.
ALTER TABLE oversight_organisations
  ADD COLUMN IF NOT EXISTS contact_email VARCHAR(320),
  ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(32);
