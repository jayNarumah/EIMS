-- Mirror school ownership type in tenant settings (control plane remains source of truth).

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'organization.school_type', 'tenant', '"government"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'organization.school_type' AND scope_type = 'tenant' AND is_active
);
