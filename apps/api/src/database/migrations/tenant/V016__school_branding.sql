-- School portal branding: display name, short name, logos, theme colours.

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.display_name', 'tenant', '"School"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'branding.display_name' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.short_name', 'tenant', '"School"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'branding.short_name' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.logo_mark_url', 'tenant', '""'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'branding.logo_mark_url' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.logo_url', 'tenant', '""'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'branding.logo_url' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.theme', 'tenant',
  '{"deepGreen":"#123D36","green":"#27846B","gold":"#C9A15D","light":"#F4F7F6"}'::jsonb,
  'object'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'branding.theme' AND scope_type = 'tenant' AND is_active
);
