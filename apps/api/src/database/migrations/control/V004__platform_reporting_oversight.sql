-- Platform analytics permissions + oversight (gov/NGO) scoped aggregate access.

INSERT INTO platform_permissions (code, description)
VALUES
  ('platform.reports.view', 'View landlord analytics reports'),
  ('platform.reports.export', 'Export landlord analytics reports'),
  ('oversight.reports.view', 'View jurisdiction/programme oversight reports'),
  ('oversight.reports.export', 'Export oversight reports')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
CROSS JOIN platform_permissions p
WHERE r.code = 'platform_owner'
  AND p.code IN (
    'platform.reports.view',
    'platform.reports.export',
    'oversight.reports.view',
    'oversight.reports.export'
  )
ON CONFLICT DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
INNER JOIN platform_permissions p ON p.code IN (
  'platform.reports.view',
  'platform.reports.export'
)
WHERE r.code = 'platform_support'
ON CONFLICT DO NOTHING;

CREATE TABLE oversight_organisations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_type VARCHAR(16) NOT NULL,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  jurisdiction_code VARCHAR(64),
  programme_code VARCHAR(64),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT oversight_organisations_type_chk CHECK (org_type IN ('government', 'ngo'))
);

CREATE TABLE oversight_org_tenant_scopes (
  organisation_id UUID NOT NULL REFERENCES oversight_organisations (id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  PRIMARY KEY (organisation_id, tenant_id)
);

INSERT INTO oversight_organisations (org_type, code, name, jurisdiction_code, programme_code)
VALUES
  ('government', 'kd-subeb', 'Kaduna State Universal Basic Education Board', 'NG-KD', NULL),
  ('ngo', 'educate-north', 'Educate Northern Nigeria Initiative', NULL, 'PROG-LITERACY')
ON CONFLICT (code) DO NOTHING;

INSERT INTO plan_entitlements (plan_id, feature_key, limit_value)
SELECT p.id, e.feature_key, e.limit_value
FROM plans p
CROSS JOIN (
  VALUES
    ('modules.reporting', NULL::int),
    ('modules.attendance', NULL::int),
    ('modules.fees', NULL::int),
    ('modules.accounting', NULL::int),
    ('modules.payroll', NULL::int),
    ('modules.ops', NULL::int)
) AS e(feature_key, limit_value)
WHERE p.code IN ('starter', 'professional', 'enterprise', 'pay_once')
ON CONFLICT (plan_id, feature_key) DO NOTHING;
