-- Flexible student admission number generation (INV-05).
-- Pattern tokens are expanded at enroll/create time; sequences are allocated atomically.

CREATE TABLE IF NOT EXISTS number_sequences (
  kind VARCHAR(64) NOT NULL,
  scope_key VARCHAR(191) NOT NULL,
  next_value BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT number_sequences_pk PRIMARY KEY (kind, scope_key),
  CONSTRAINT number_sequences_next_chk CHECK (next_value >= 1)
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'admissions.number_pattern', 'tenant', '"{PREFIX}/{YYYY}/{SEQ:4}"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'admissions.number_pattern' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'admissions.number_prefix', 'tenant', '"STU"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'admissions.number_prefix' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'admissions.number_sequence_scope', 'tenant', '"year"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'admissions.number_sequence_scope' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'admissions.allow_manual_admission_number', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'admissions.allow_manual_admission_number' AND scope_type = 'tenant' AND is_active
);
