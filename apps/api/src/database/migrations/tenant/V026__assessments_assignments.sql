-- Teacher subject assignment, assessment schemes, score workflow, report approval.

CREATE TABLE IF NOT EXISTS academic_staff_subject_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  staff_user_id UUID NOT NULL REFERENCES staff_users (id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES academic_classes (id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES academic_subjects (id) ON DELETE RESTRICT,
  session_id UUID REFERENCES academic_sessions (id) ON DELETE SET NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_staff_subject_assignments_status_chk CHECK (status IN ('active', 'inactive')),
  CONSTRAINT academic_staff_subject_assignments_uq UNIQUE (staff_user_id, class_id, subject_id)
);

CREATE INDEX IF NOT EXISTS academic_staff_subject_assignments_branch_idx
  ON academic_staff_subject_assignments (branch_id);
CREATE INDEX IF NOT EXISTS academic_staff_subject_assignments_class_idx
  ON academic_staff_subject_assignments (class_id);
CREATE INDEX IF NOT EXISTS academic_staff_subject_assignments_staff_idx
  ON academic_staff_subject_assignments (staff_user_id);

CREATE TABLE IF NOT EXISTS exam_assessment_schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID REFERENCES branches (id) ON DELETE CASCADE,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  pass_mark_percent NUMERIC(5, 2) NOT NULL DEFAULT 40,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_assessment_schemes_status_chk CHECK (status IN ('active', 'inactive')),
  CONSTRAINT exam_assessment_schemes_pass_chk CHECK (pass_mark_percent >= 0 AND pass_mark_percent <= 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS exam_assessment_schemes_tenant_code_uq
  ON exam_assessment_schemes (code)
  WHERE branch_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS exam_assessment_schemes_branch_code_uq
  ON exam_assessment_schemes (branch_id, code)
  WHERE branch_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS exam_assessment_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID NOT NULL REFERENCES exam_assessment_schemes (id) ON DELETE CASCADE,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  max_marks INT NOT NULL DEFAULT 100,
  weight_bps INT NOT NULL DEFAULT 10000,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_assessment_components_marks_chk CHECK (max_marks > 0),
  CONSTRAINT exam_assessment_components_weight_chk CHECK (weight_bps > 0 AND weight_bps <= 100000),
  CONSTRAINT exam_assessment_components_scheme_code_uq UNIQUE (scheme_id, code)
);

CREATE TABLE IF NOT EXISTS exam_grade_bands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID NOT NULL REFERENCES exam_assessment_schemes (id) ON DELETE CASCADE,
  label VARCHAR(16) NOT NULL,
  min_percent NUMERIC(5, 2) NOT NULL,
  max_percent NUMERIC(5, 2) NOT NULL,
  remark VARCHAR(255),
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_grade_bands_range_chk CHECK (max_percent >= min_percent),
  CONSTRAINT exam_grade_bands_bounds_chk CHECK (min_percent >= 0 AND max_percent <= 100),
  CONSTRAINT exam_grade_bands_scheme_label_uq UNIQUE (scheme_id, label)
);

ALTER TABLE exam_result_periods
  ADD COLUMN IF NOT EXISTS scheme_id UUID REFERENCES exam_assessment_schemes (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS term_id UUID REFERENCES academic_terms (id) ON DELETE SET NULL;

ALTER TABLE exam_results
  ADD COLUMN IF NOT EXISTS workflow_status VARCHAR(32) NOT NULL DEFAULT 'draft',
  ADD COLUMN IF NOT EXISTS period_id UUID REFERENCES exam_result_periods (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES academic_classes (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS component_scores_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS entered_by UUID,
  ADD COLUMN IF NOT EXISTS submitted_by UUID,
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejection_note TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'exam_results_workflow_status_chk'
  ) THEN
    ALTER TABLE exam_results
      ADD CONSTRAINT exam_results_workflow_status_chk
      CHECK (workflow_status IN ('draft', 'submitted', 'approved', 'rejected'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS exam_results_workflow_idx ON exam_results (workflow_status);
CREATE INDEX IF NOT EXISTS exam_results_period_idx ON exam_results (period_id);

ALTER TABLE exam_report_cards
  ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'issued',
  ADD COLUMN IF NOT EXISTS approved_by UUID,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'exam_report_cards_status_chk'
  ) THEN
    ALTER TABLE exam_report_cards
      ADD CONSTRAINT exam_report_cards_status_chk
      CHECK (status IN ('draft', 'approved', 'issued'));
  END IF;
END $$;

INSERT INTO permissions (code, description)
VALUES
  ('academics.assignments.view', 'View class subject offerings and teaching assignments'),
  ('academics.assignments.manage', 'Manage class subjects and teacher teaching load'),
  ('exams.schemes.view', 'View assessment schemes and grade bands'),
  ('exams.schemes.manage', 'Manage assessment schemes, components, and grade bands'),
  ('exams.results.approve', 'Approve or reject submitted exam scores and results')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('school_super_admin', 'branch_admin')
  AND p.code IN (
    'academics.assignments.view',
    'academics.assignments.manage',
    'exams.schemes.view',
    'exams.schemes.manage',
    'exams.results.approve'
  )
ON CONFLICT DO NOTHING;

-- Default tenant-wide scheme (CA 40 + Exam 60) with classic grade bands.
INSERT INTO exam_assessment_schemes (code, name, pass_mark_percent, is_default, status)
SELECT 'default-ca-exam', 'CA + Exam (40/60)', 40, TRUE, 'active'
WHERE NOT EXISTS (
  SELECT 1 FROM exam_assessment_schemes WHERE code = 'default-ca-exam' AND branch_id IS NULL
);

INSERT INTO exam_assessment_components (scheme_id, code, name, max_marks, weight_bps, sort_order)
SELECT s.id, c.code, c.name, c.max_marks, c.weight_bps, c.sort_order
FROM exam_assessment_schemes s
CROSS JOIN (
  VALUES
    ('ca', 'Continuous assessment', 40, 4000, 1),
    ('exam', 'Examination', 60, 6000, 2)
) AS c(code, name, max_marks, weight_bps, sort_order)
WHERE s.code = 'default-ca-exam' AND s.branch_id IS NULL
ON CONFLICT (scheme_id, code) DO NOTHING;

INSERT INTO exam_grade_bands (scheme_id, label, min_percent, max_percent, remark, sort_order)
SELECT s.id, b.label, b.min_percent, b.max_percent, b.remark, b.sort_order
FROM exam_assessment_schemes s
CROSS JOIN (
  VALUES
    ('A', 70::numeric, 100::numeric, 'Excellent', 1),
    ('B', 60::numeric, 69.99::numeric, 'Very good', 2),
    ('C', 50::numeric, 59.99::numeric, 'Credit', 3),
    ('D', 40::numeric, 49.99::numeric, 'Pass', 4),
    ('F', 0::numeric, 39.99::numeric, 'Fail', 5)
) AS b(label, min_percent, max_percent, remark, sort_order)
WHERE s.code = 'default-ca-exam' AND s.branch_id IS NULL
ON CONFLICT (scheme_id, label) DO NOTHING;
