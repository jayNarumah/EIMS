-- INTG-01: school EMIS aggregate export permission + settings keys.
INSERT INTO permissions (code, description)
VALUES
  ('integrations.emis.export', 'Export aggregate EMIS payloads (no pupil PII)')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('school_super_admin', 'branch_admin')
  AND p.code = 'integrations.emis.export'
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'integrations.emis.enabled', 'tenant', 'false'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'integrations.emis.enabled' AND scope_type = 'tenant' AND scope_id IS NULL
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'integrations.emis.adapter', 'tenant', '"csv_local"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'integrations.emis.adapter' AND scope_type = 'tenant' AND scope_id IS NULL
);
