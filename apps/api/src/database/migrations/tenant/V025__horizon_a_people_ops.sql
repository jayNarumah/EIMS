-- Horizon A leftovers: student transfers, HR recruitment/exit, ops hostel/clinic/library/procurement/website.

ALTER TABLE communication_outbox DROP CONSTRAINT IF EXISTS communication_channel_chk;
ALTER TABLE communication_outbox
  ADD CONSTRAINT communication_channel_chk CHECK (channel IN ('email', 'sms', 'whatsapp', 'push'));

CREATE TABLE IF NOT EXISTS student_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  from_branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  to_branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  from_enrollment_id UUID REFERENCES student_enrollments (id) ON DELETE SET NULL,
  to_enrollment_id UUID REFERENCES student_enrollments (id) ON DELETE SET NULL,
  reason TEXT,
  effective_on DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS student_transfers_student_idx ON student_transfers (student_id);

CREATE TABLE IF NOT EXISTS hr_vacancies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES branches (id) ON DELETE RESTRICT,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT hr_vacancies_status_chk CHECK (status IN ('open', 'closed', 'filled'))
);

CREATE TABLE IF NOT EXISTS hr_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vacancy_id UUID NOT NULL REFERENCES hr_vacancies (id) ON DELETE CASCADE,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(320) NOT NULL,
  phone VARCHAR(64),
  notes TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  staff_user_id UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT hr_applications_status_chk CHECK (
    status IN ('submitted', 'shortlisted', 'offered', 'hired', 'rejected')
  )
);

CREATE TABLE IF NOT EXISTS staff_exits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE RESTRICT,
  reason TEXT NOT NULL,
  exit_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ops_hostel_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  capacity INT NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_hostel_rooms_capacity_chk CHECK (capacity > 0),
  CONSTRAINT ops_hostel_rooms_branch_code_uq UNIQUE (branch_id, code)
);

CREATE TABLE IF NOT EXISTS ops_hostel_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES ops_hostel_rooms (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_hostel_allocations_room_student_uq UNIQUE (room_id, student_id)
);

CREATE TABLE IF NOT EXISTS ops_clinic_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  complaint VARCHAR(500) NOT NULL,
  notes TEXT,
  recorded_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  visited_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS ops_clinic_visits_branch_idx ON ops_clinic_visits (branch_id);

CREATE TABLE IF NOT EXISTS ops_library_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  barcode VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  copies INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_library_items_copies_chk CHECK (copies > 0),
  CONSTRAINT ops_library_items_branch_barcode_uq UNIQUE (branch_id, barcode)
);

CREATE TABLE IF NOT EXISTS ops_library_loans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES ops_library_items (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  due_on DATE,
  returned_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ops_procurement_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  title VARCHAR(255) NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  notes TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  approved_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_procurement_amount_chk CHECK (amount_minor > 0),
  CONSTRAINT ops_procurement_status_chk CHECK (status IN ('submitted', 'approved', 'rejected'))
);

CREATE TABLE IF NOT EXISTS website_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body_text TEXT NOT NULL,
  published BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT website_pages_slug_uq UNIQUE (slug)
);

INSERT INTO permissions (code, description)
VALUES
  ('hr.recruitment.view', 'View recruitment vacancies and applications'),
  ('hr.recruitment.manage', 'Manage recruitment and hire into staff records'),
  ('hr.exit.manage', 'Offboard staff and revoke access'),
  ('ops.hostel.view', 'View hostel rooms and allocations'),
  ('ops.hostel.manage', 'Manage hostel rooms and allocations'),
  ('ops.clinic.view', 'View clinic visits (school-scoped)'),
  ('ops.clinic.manage', 'Record clinic visits'),
  ('ops.library.view', 'View library catalogue and loans'),
  ('ops.library.manage', 'Manage library catalogue and loans'),
  ('ops.procurement.view', 'View procurement requests'),
  ('ops.procurement.manage', 'Submit procurement requests'),
  ('ops.procurement.approve', 'Approve procurement requests'),
  ('ops.website.view', 'View school website pages'),
  ('ops.website.manage', 'Publish school website pages')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('branch_admin', 'school_super_admin')
  AND p.code IN (
    'hr.recruitment.view', 'hr.recruitment.manage', 'hr.exit.manage',
    'ops.hostel.view', 'ops.hostel.manage',
    'ops.clinic.view', 'ops.clinic.manage',
    'ops.library.view', 'ops.library.manage',
    'ops.procurement.view', 'ops.procurement.manage', 'ops.procurement.approve',
    'ops.website.view', 'ops.website.manage'
  )
ON CONFLICT DO NOTHING;
