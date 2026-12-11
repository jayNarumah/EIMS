-- Live fee checkouts + payroll payouts (Paystack).

CREATE TABLE payment_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES fee_invoices (id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  provider VARCHAR(32) NOT NULL DEFAULT 'paystack',
  reference VARCHAR(128) NOT NULL UNIQUE,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  status VARCHAR(32) NOT NULL DEFAULT 'initialized',
  authorization_url TEXT,
  provider_ref VARCHAR(128),
  payer_email VARCHAR(320),
  initiated_by_family_user_id UUID REFERENCES family_users (id) ON DELETE SET NULL,
  initiated_by_staff_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payment_intents_amount_chk CHECK (amount_minor > 0),
  CONSTRAINT payment_intents_status_chk CHECK (
    status IN ('initialized', 'pending', 'success', 'failed', 'abandoned')
  )
);

CREATE INDEX payment_intents_invoice_idx ON payment_intents (invoice_id);

ALTER TABLE payroll_items
  ADD COLUMN IF NOT EXISTS bank_code VARCHAR(16),
  ADD COLUMN IF NOT EXISTS account_number VARCHAR(32),
  ADD COLUMN IF NOT EXISTS account_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS recipient_code VARCHAR(64);

CREATE TABLE payroll_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES payroll_runs (id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES payroll_items (id) ON DELETE CASCADE,
  provider VARCHAR(32) NOT NULL DEFAULT 'paystack',
  reference VARCHAR(128) NOT NULL UNIQUE,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  status VARCHAR(32) NOT NULL DEFAULT 'queued',
  transfer_code VARCHAR(128),
  provider_ref VARCHAR(128),
  error_message TEXT,
  raw_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT payroll_payouts_amount_chk CHECK (amount_minor > 0),
  CONSTRAINT payroll_payouts_status_chk CHECK (
    status IN ('queued', 'pending', 'success', 'failed')
  )
);

CREATE INDEX payroll_payouts_run_idx ON payroll_payouts (run_id);

INSERT INTO permissions (code, description)
VALUES
  ('fees.checkout.initiate', 'Initiate online fee checkout'),
  ('fees.checkout.verify', 'Verify online fee payments'),
  ('payroll.payouts.execute', 'Execute payroll payouts via payment provider')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN ('fees.checkout.initiate', 'fees.checkout.verify', 'payroll.payouts.execute')
ON CONFLICT DO NOTHING;
