-- Report periods, cards, LMS submissions, transport fleet.

CREATE TABLE IF NOT EXISTS exam_result_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  academic_session_id UUID REFERENCES academic_sessions (id) ON DELETE SET NULL,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  starts_on DATE,
  ends_on DATE,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_result_periods_status_chk CHECK (status IN ('open', 'closed')),
  CONSTRAINT exam_result_periods_branch_code_uq UNIQUE (branch_id, code)
);

CREATE TABLE IF NOT EXISTS exam_subject_weightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id UUID NOT NULL REFERENCES exam_result_periods (id) ON DELETE CASCADE,
  subject_id UUID REFERENCES academic_subjects (id) ON DELETE SET NULL,
  paper_id UUID REFERENCES exam_papers (id) ON DELETE CASCADE,
  weight_bps INT NOT NULL DEFAULT 10000,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_subject_weightings_bps_chk CHECK (weight_bps > 0 AND weight_bps <= 100000),
  CONSTRAINT exam_subject_weightings_target_chk CHECK (subject_id IS NOT NULL OR paper_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS exam_subject_weightings_paper_uq
  ON exam_subject_weightings (period_id, paper_id)
  WHERE paper_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS exam_report_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id UUID NOT NULL REFERENCES exam_result_periods (id) ON DELETE RESTRICT,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  average_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  grade_label VARCHAR(16),
  lines_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  html_snapshot TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  issued_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_report_cards_student_period_uq UNIQUE (period_id, student_id)
);

CREATE TABLE IF NOT EXISTS lms_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES lms_assignments (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  body_text TEXT NOT NULL DEFAULT '',
  attachment_key VARCHAR(512),
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  score_marks INT,
  feedback TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  graded_at TIMESTAMPTZ,
  graded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT lms_submissions_status_chk CHECK (status IN ('submitted', 'graded', 'returned')),
  CONSTRAINT lms_submissions_assignment_student_uq UNIQUE (assignment_id, student_id)
);

CREATE TABLE IF NOT EXISTS ops_transport_vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  plate_number VARCHAR(32) NOT NULL,
  label VARCHAR(255) NOT NULL,
  capacity INT NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_transport_vehicles_capacity_chk CHECK (capacity > 0),
  CONSTRAINT ops_transport_vehicles_plate_uq UNIQUE (branch_id, plate_number)
);

CREATE TABLE IF NOT EXISTS ops_transport_routes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  vehicle_id UUID REFERENCES ops_transport_vehicles (id) ON DELETE SET NULL,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  departure_time VARCHAR(16),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_transport_routes_branch_code_uq UNIQUE (branch_id, code)
);

CREATE TABLE IF NOT EXISTS ops_transport_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  route_id UUID NOT NULL REFERENCES ops_transport_routes (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE RESTRICT,
  pickup_point VARCHAR(255),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ops_transport_assignments_route_student_uq UNIQUE (route_id, student_id)
);

INSERT INTO permissions (code, description)
VALUES
  ('exams.report_cards.view', 'View exam report cards'),
  ('exams.report_cards.manage', 'Generate and manage exam report cards'),
  ('lms.submissions.view', 'View LMS assignment submissions'),
  ('lms.submissions.manage', 'Grade LMS assignment submissions'),
  ('ops.transport.view', 'View transport fleet and routes'),
  ('ops.transport.manage', 'Manage transport fleet and student assignments')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('branch_admin', 'school_super_admin')
  AND p.code IN (
    'exams.report_cards.view', 'exams.report_cards.manage',
    'lms.submissions.view', 'lms.submissions.manage',
    'ops.transport.view', 'ops.transport.manage'
  )
ON CONFLICT DO NOTHING;
