-- Payment groups with line items, audience assignment, and partial-pay rules (FEE-01).

CREATE TABLE IF NOT EXISTS fee_payment_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  allow_partial BOOLEAN NOT NULL DEFAULT TRUE,
  min_payment_minor BIGINT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, code),
  CONSTRAINT fee_payment_groups_min_chk CHECK (min_payment_minor >= 0)
);

CREATE TABLE IF NOT EXISTS fee_payment_group_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES fee_payment_groups (id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  amount_minor BIGINT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fee_payment_group_items_amount_chk CHECK (amount_minor >= 0)
);

CREATE INDEX IF NOT EXISTS fee_payment_group_items_group_idx
  ON fee_payment_group_items (group_id, sort_order);

CREATE TABLE IF NOT EXISTS fee_payment_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES fee_payment_groups (id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  target_type VARCHAR(32) NOT NULL,
  target_id UUID,
  due_on DATE,
  invoice_count INT NOT NULL DEFAULT 0,
  total_amount_minor BIGINT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fee_payment_assignments_target_chk CHECK (
    target_type IN ('student', 'class', 'section', 'branch')
  ),
  CONSTRAINT fee_payment_assignments_target_id_chk CHECK (
    (target_type = 'branch' AND target_id IS NULL)
    OR (target_type <> 'branch' AND target_id IS NOT NULL)
  )
);

ALTER TABLE fee_invoices
  ADD COLUMN IF NOT EXISTS group_id UUID REFERENCES fee_payment_groups (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assignment_id UUID REFERENCES fee_payment_assignments (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS allow_partial BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS min_payment_minor BIGINT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fee_invoices_min_payment_chk'
  ) THEN
    ALTER TABLE fee_invoices
      ADD CONSTRAINT fee_invoices_min_payment_chk CHECK (min_payment_minor >= 0);
  END IF;
END $$;

-- Backfill legacy fee structures as single-item payment groups.
INSERT INTO fee_payment_groups (
  id, branch_id, code, name, description, currency, allow_partial, min_payment_minor, active, created_at
)
SELECT
  s.id,
  s.branch_id,
  s.code,
  s.name,
  NULL,
  s.currency,
  TRUE,
  0,
  s.active,
  s.created_at
FROM fee_structures s
WHERE NOT EXISTS (
  SELECT 1 FROM fee_payment_groups g WHERE g.branch_id = s.branch_id AND g.code = s.code
);

INSERT INTO fee_payment_group_items (group_id, name, amount_minor, sort_order)
SELECT g.id, 'Fee Item', s.amount_minor, 10
FROM fee_structures s
INNER JOIN fee_payment_groups g ON g.branch_id = s.branch_id AND g.code = s.code
WHERE NOT EXISTS (
  SELECT 1 FROM fee_payment_group_items i WHERE i.group_id = g.id
);

-- Group checkout may cover several invoices in one Paystack intent.
ALTER TABLE payment_intents
  ALTER COLUMN invoice_id DROP NOT NULL;

ALTER TABLE payment_intents
  ADD COLUMN IF NOT EXISTS invoice_ids_json JSONB NOT NULL DEFAULT '[]'::jsonb;
