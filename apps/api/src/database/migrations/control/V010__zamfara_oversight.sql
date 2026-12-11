-- Zamfara-only oversight hierarchy + officer role (INV-13 jurisdiction scope).

INSERT INTO platform_roles (code, name)
VALUES ('oversight_officer', 'Oversight Officer')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
INNER JOIN platform_permissions p ON p.code IN (
  'oversight.reports.view',
  'oversight.reports.export'
)
WHERE r.code = 'oversight_officer'
ON CONFLICT DO NOTHING;

UPDATE oversight_organisations
SET active = FALSE
WHERE code IN ('kd-subeb', 'educate-north');

INSERT INTO oversight_organisations (org_type, code, name, jurisdiction_code, programme_code, active)
VALUES
  ('government', 'ubec-zamfara', 'UBEC — Zamfara State Desk', 'NG-ZA', NULL, TRUE),
  ('government', 'zsubeb', 'Zamfara State Universal Basic Education Board (ZSUBEB)', 'NG-ZA', NULL, TRUE),
  ('government', 'lgea-gusau', 'Gusau Local Government Education Authority', 'NG-ZA-GUS', NULL, TRUE),
  ('government', 'lgea-kaura-namoda', 'Kaura Namoda Local Government Education Authority', 'NG-ZA-KNM', NULL, TRUE),
  ('government', 'lgea-talata-mafara', 'Talata Mafara Local Government Education Authority', 'NG-ZA-TMF', NULL, TRUE),
  ('ngo', 'educate-zamfara', 'Educate Zamfara Initiative', 'NG-ZA', 'PROG-ZA-LITERACY', TRUE)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  jurisdiction_code = EXCLUDED.jurisdiction_code,
  programme_code = EXCLUDED.programme_code,
  org_type = EXCLUDED.org_type,
  active = TRUE;
