-- People domain: students, admissions lifecycle, guardians, enrollments, HR staff directory.
-- Classes/sections remain tenant-defined (ACAD-01). Branch isolation on student/staff home branch.

ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS employee_code VARCHAR(64),
  ADD COLUMN IF NOT EXISTS phone VARCHAR(64),
  ADD COLUMN IF NOT EXISTS hire_date DATE,
  ADD COLUMN IF NOT EXISTS employment_status VARCHAR(32) NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS home_branch_id UUID REFERENCES branches (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'staff_users_employment_status_chk'
  ) THEN
    ALTER TABLE staff_users
      ADD CONSTRAINT staff_users_employment_status_chk
      CHECK (employment_status IN ('active', 'on_leave', 'terminated'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS staff_users_employee_code_unique
  ON staff_users (employee_code)
  WHERE employee_code IS NOT NULL;

CREATE TABLE guardians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(320),
  phone VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_number VARCHAR(64) NOT NULL,
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128) NOT NULL,
  other_names VARCHAR(255),
  date_of_birth DATE,
  gender VARCHAR(32) NOT NULL DEFAULT 'unspecified',
  home_branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  programme_code VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT students_admission_number_unique UNIQUE (admission_number),
  CONSTRAINT students_status_chk CHECK (status IN ('prospect', 'active', 'alumni', 'withdrawn', 'transferred')),
  CONSTRAINT students_gender_chk CHECK (gender IN ('female', 'male', 'other', 'unspecified'))
);

CREATE INDEX students_home_branch_idx ON students (home_branch_id);
CREATE INDEX students_status_idx ON students (status);

CREATE TABLE student_guardians (
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  guardian_id UUID NOT NULL REFERENCES guardians (id) ON DELETE CASCADE,
  relationship VARCHAR(64) NOT NULL DEFAULT 'guardian',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (student_id, guardian_id)
);

CREATE TABLE admission_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_number VARCHAR(64) NOT NULL,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  student_id UUID REFERENCES students (id) ON DELETE SET NULL,
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128) NOT NULL,
  other_names VARCHAR(255),
  date_of_birth DATE,
  gender VARCHAR(32) NOT NULL DEFAULT 'unspecified',
  guardian_name VARCHAR(255),
  guardian_email VARCHAR(320),
  guardian_phone VARCHAR(64),
  guardian_relationship VARCHAR(64),
  target_session_id UUID REFERENCES academic_sessions (id) ON DELETE SET NULL,
  target_class_id UUID REFERENCES academic_classes (id) ON DELETE SET NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  decision_notes TEXT,
  submitted_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  enrolled_at TIMESTAMPTZ,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT admission_applications_number_unique UNIQUE (application_number),
  CONSTRAINT admission_applications_status_chk CHECK (
    status IN (
      'draft',
      'submitted',
      'under_review',
      'offered',
      'accepted',
      'enrolled',
      'rejected',
      'withdrawn'
    )
  ),
  CONSTRAINT admission_applications_gender_chk CHECK (gender IN ('female', 'male', 'other', 'unspecified'))
);

CREATE INDEX admission_applications_branch_idx ON admission_applications (branch_id);
CREATE INDEX admission_applications_status_idx ON admission_applications (status);

CREATE TABLE student_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES academic_classes (id) ON DELETE RESTRICT,
  session_id UUID NOT NULL REFERENCES academic_sessions (id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  programme_code VARCHAR(64),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  left_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT student_enrollments_status_chk CHECK (
    status IN ('active', 'completed', 'transferred', 'withdrawn')
  )
);

CREATE UNIQUE INDEX student_enrollments_active_unique
  ON student_enrollments (
    student_id,
    session_id,
    COALESCE(programme_code, '')
  )
  WHERE status = 'active';

CREATE INDEX student_enrollments_branch_idx ON student_enrollments (branch_id);
CREATE INDEX student_enrollments_student_idx ON student_enrollments (student_id);

INSERT INTO permissions (code, description)
VALUES
  ('students.records.view', 'View student records'),
  ('students.records.manage', 'Create and update student records'),
  ('students.admissions.view', 'View admission applications'),
  ('students.admissions.manage', 'Manage admission applications'),
  ('students.reports.export', 'Export student reports'),
  ('hr.staff.view', 'View staff directory'),
  ('hr.staff.manage', 'Create and update staff profiles'),
  ('hr.roles.assign', 'Assign scoped staff roles'),
  ('hr.reports.export', 'Export staff reports')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN (
    'students.records.view',
    'students.records.manage',
    'students.admissions.view',
    'students.admissions.manage',
    'students.reports.export',
    'hr.staff.view',
    'hr.staff.manage',
    'hr.roles.assign',
    'hr.reports.export'
  )
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p ON p.code IN (
  'students.records.view',
  'students.records.manage',
  'students.admissions.view',
  'students.admissions.manage',
  'hr.staff.view'
)
WHERE r.code = 'branch_admin'
ON CONFLICT DO NOTHING;

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'admissions.require_guardian', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'admissions.require_guardian' AND scope_type = 'tenant' AND is_active
);

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'admissions.auto_admission_number', 'tenant', 'true'::jsonb, 'boolean'
WHERE NOT EXISTS (
  SELECT 1 FROM settings
  WHERE key = 'admissions.auto_admission_number' AND scope_type = 'tenant' AND is_active
);
