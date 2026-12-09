-- Security hardening: preserve schedule branch scope; payroll approval permission (INV-04/12/14).

ALTER TABLE report_schedules
  ADD COLUMN IF NOT EXISTS branch_scope_json JSONB NOT NULL DEFAULT '"all"'::jsonb;

INSERT INTO permissions (code, description)
VALUES
  ('payroll.runs.approve', 'Approve payroll runs (maker-checker)'),
  ('fees.payments.record', 'Record fee payments against invoices')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN ('payroll.runs.approve', 'fees.payments.record')
ON CONFLICT DO NOTHING;

-- Branch admins may record payments but cannot approve payroll (INV-12 separation).
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p ON p.code = 'fees.payments.record'
WHERE r.code = 'branch_admin'
ON CONFLICT DO NOTHING;
