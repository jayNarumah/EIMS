-- Shared reporting engine + operational fact tables for authorized reports (RPT-01).
-- Money stored as integer minor units. Reports enforce the same branch scope as APIs (INV-14).

CREATE TABLE report_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_key VARCHAR(128) NOT NULL,
  cron VARCHAR(64) NOT NULL,
  format VARCHAR(16) NOT NULL DEFAULT 'csv',
  recipients_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  filters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Lagos',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  next_run_at TIMESTAMPTZ,
  last_run_at TIMESTAMPTZ,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT report_schedules_format_chk CHECK (format IN ('json', 'csv'))
);

CREATE INDEX report_schedules_next_run_idx ON report_schedules (active, next_run_at);

CREATE TABLE report_delivery_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID REFERENCES report_schedules (id) ON DELETE SET NULL,
  report_key VARCHAR(128) NOT NULL,
  format VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL,
  recipient_count INT NOT NULL DEFAULT 0,
  row_count INT NOT NULL DEFAULT 0,
  totals_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT report_delivery_log_status_chk CHECK (status IN ('queued', 'delivered', 'failed'))
);

CREATE TABLE attendance_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  subject_type VARCHAR(16) NOT NULL,
  subject_id UUID NOT NULL,
  event_type VARCHAR(16) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  latitude NUMERIC(10, 7),
  longitude NUMERIC(10, 7),
  within_geofence BOOLEAN,
  recorded_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT attendance_events_subject_chk CHECK (subject_type IN ('student', 'staff')),
  CONSTRAINT attendance_events_type_chk CHECK (event_type IN ('check_in', 'check_out', 'absent', 'late'))
);

CREATE INDEX attendance_events_branch_time_idx ON attendance_events (branch_id, occurred_at DESC);

CREATE TABLE fee_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  student_id UUID REFERENCES students (id) ON DELETE SET NULL,
  invoice_number VARCHAR(64) NOT NULL UNIQUE,
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  issued_on DATE NOT NULL DEFAULT CURRENT_DATE,
  due_on DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fee_invoices_amount_chk CHECK (amount_minor >= 0),
  CONSTRAINT fee_invoices_status_chk CHECK (status IN ('open', 'partial', 'paid', 'void'))
);

CREATE TABLE fee_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES fee_invoices (id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  method VARCHAR(32) NOT NULL DEFAULT 'cash',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT fee_payments_amount_chk CHECK (amount_minor > 0)
);

CREATE TABLE gl_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  account_type VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT gl_accounts_type_chk CHECK (account_type IN ('asset', 'liability', 'equity', 'income', 'expense'))
);

CREATE TABLE gl_journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  entry_number VARCHAR(64) NOT NULL UNIQUE,
  memo TEXT,
  posted_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE gl_journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id UUID NOT NULL REFERENCES gl_journal_entries (id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES gl_accounts (id) ON DELETE RESTRICT,
  debit_minor BIGINT NOT NULL DEFAULT 0,
  credit_minor BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT gl_journal_lines_amount_chk CHECK (
    (debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0)
  )
);

CREATE TABLE payroll_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  period_label VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  total_gross_minor BIGINT NOT NULL DEFAULT 0,
  total_net_minor BIGINT NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  approved_at TIMESTAMPTZ,
  CONSTRAINT payroll_runs_status_chk CHECK (status IN ('draft', 'approved', 'paid', 'cancelled'))
);

CREATE TABLE payroll_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES payroll_runs (id) ON DELETE CASCADE,
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE RESTRICT,
  gross_minor BIGINT NOT NULL,
  net_minor BIGINT NOT NULL,
  CONSTRAINT payroll_items_amount_chk CHECK (gross_minor >= 0 AND net_minor >= 0)
);

CREATE TABLE ops_inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  sku VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  quantity_on_hand INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_inventory_items_branch_sku_unique UNIQUE (branch_id, sku),
  CONSTRAINT ops_inventory_qty_chk CHECK (quantity_on_hand >= 0)
);

CREATE TABLE ops_inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES ops_inventory_items (id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  movement_type VARCHAR(16) NOT NULL,
  quantity INT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_inventory_movements_type_chk CHECK (movement_type IN ('in', 'out', 'adjust')),
  CONSTRAINT ops_inventory_movements_qty_chk CHECK (quantity <> 0)
);

INSERT INTO gl_accounts (code, name, account_type)
VALUES
  ('1000', 'Cash', 'asset'),
  ('1100', 'Receivables', 'asset'),
  ('4000', 'Fee Income', 'income'),
  ('5000', 'Operating Expense', 'expense'),
  ('2100', 'Payroll Payable', 'liability')
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, description)
VALUES
  ('reports.catalog.view', 'View report catalog'),
  ('reports.run', 'Run interactive reports'),
  ('reports.export', 'Export reports'),
  ('reports.schedule.manage', 'Manage report schedules'),
  ('attendance.records.view', 'View attendance records'),
  ('attendance.students.record', 'Record student attendance'),
  ('fees.invoices.view', 'View fee invoices'),
  ('fees.invoices.manage', 'Manage fee invoices and payments'),
  ('accounting.journals.view', 'View accounting journals'),
  ('accounting.journals.manage', 'Post accounting journals'),
  ('payroll.runs.view', 'View payroll runs'),
  ('payroll.runs.manage', 'Manage payroll runs'),
  ('ops.inventory.view', 'View inventory'),
  ('ops.inventory.manage', 'Manage inventory movements')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN (
    'reports.catalog.view',
    'reports.run',
    'reports.export',
    'reports.schedule.manage',
    'attendance.records.view',
    'attendance.students.record',
    'fees.invoices.view',
    'fees.invoices.manage',
    'accounting.journals.view',
    'accounting.journals.manage',
    'payroll.runs.view',
    'payroll.runs.manage',
    'ops.inventory.view',
    'ops.inventory.manage'
  )
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p ON p.code IN (
  'reports.catalog.view',
  'reports.run',
  'reports.export',
  'attendance.records.view',
  'attendance.students.record',
  'fees.invoices.view',
  'ops.inventory.view'
)
WHERE r.code = 'branch_admin'
ON CONFLICT DO NOTHING;

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'attendance.geofence.enabled', 'tenant', 'false'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'attendance.geofence.enabled' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'organization.jurisdiction_code', 'tenant', '""'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'organization.jurisdiction_code' AND scope_type = 'tenant' AND is_active
);
