-- Institution payment methods + fee payment policy settings (FEE-01).

CREATE TABLE IF NOT EXISTS institution_payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES branches (id) ON DELETE CASCADE,
  method_type VARCHAR(32) NOT NULL,
  label VARCHAR(120) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT institution_payment_methods_type_chk CHECK (
    method_type IN ('cash', 'bank_transfer', 'pos', 'online')
  )
);

CREATE INDEX IF NOT EXISTS institution_payment_methods_branch_idx
  ON institution_payment_methods (branch_id, sort_order, label);

INSERT INTO permissions (code, description)
VALUES
  ('fees.methods.view', 'View institution payment methods'),
  ('fees.methods.manage', 'Manage institution payment methods')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN ('fees.methods.view', 'fees.methods.manage')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'branch_admin'
  AND p.code IN ('fees.methods.view', 'fees.methods.manage')
ON CONFLICT DO NOTHING;

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'fees.currency', 'tenant', '"NGN"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'fees.currency' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'fees.invoice_due_days', 'tenant', '14'::jsonb, 'number'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'fees.invoice_due_days' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'fees.receipt_prefix', 'tenant', '"INV"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'fees.receipt_prefix' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'fees.allow_partial_payments', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'fees.allow_partial_payments' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'fees.online_checkout_enabled', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'fees.online_checkout_enabled' AND scope_type = 'tenant' AND is_active
);

INSERT INTO institution_payment_methods (method_type, label, enabled, details_json, sort_order)
SELECT v.method_type, v.label, v.enabled, v.details_json::jsonb, v.sort_order
FROM (
  VALUES
    ('cash', 'Cash Desk', TRUE, '{}', 10),
    ('bank_transfer', 'Bank Transfer', TRUE, '{"bankName":"","accountName":"","accountNumber":"","instructions":""}', 20),
    ('pos', 'POS Terminal', TRUE, '{"provider":"","terminalId":""}', 30),
    ('online', 'Online Checkout', TRUE, '{"provider":"paystack"}', 40)
) AS v(method_type, label, enabled, details_json, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM institution_payment_methods LIMIT 1);
