-- Phase 4–7/10 domain completion: Islamiyyah, exams, CBT, LMS, fee structures,
-- expenses, offline sync queue, communications outbox.

INSERT INTO permissions (code, description)
VALUES
  ('islamiyyah.records.view', 'View Islamiyyah/Tahfiz records'),
  ('islamiyyah.records.manage', 'Manage Islamiyyah/Tahfiz records'),
  ('exams.papers.view', 'View exam papers'),
  ('exams.papers.manage', 'Manage exam papers'),
  ('exams.results.view', 'View exam results'),
  ('exams.results.manage', 'Manage exam results'),
  ('cbt.sessions.view', 'View CBT sessions'),
  ('cbt.sessions.manage', 'Manage CBT sessions'),
  ('cbt.attempt.take', 'Take CBT attempts'),
  ('lms.courses.view', 'View LMS courses'),
  ('lms.courses.manage', 'Manage LMS courses'),
  ('fees.structures.view', 'View fee structures'),
  ('fees.structures.manage', 'Manage fee structures'),
  ('expenses.claims.view', 'View expenses'),
  ('expenses.claims.manage', 'Submit/manage expenses'),
  ('expenses.claims.approve', 'Approve expenses'),
  ('comms.send', 'Send tenant-branded communications'),
  ('offline.sync', 'Synchronize offline records')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN (
    'islamiyyah.records.view', 'islamiyyah.records.manage',
    'exams.papers.view', 'exams.papers.manage', 'exams.results.view', 'exams.results.manage',
    'cbt.sessions.view', 'cbt.sessions.manage', 'cbt.attempt.take',
    'lms.courses.view', 'lms.courses.manage',
    'fees.structures.view', 'fees.structures.manage',
    'expenses.claims.view', 'expenses.claims.manage', 'expenses.claims.approve',
    'comms.send', 'offline.sync'
  )
ON CONFLICT DO NOTHING;

INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT 'branding.display_name', 'tenant', '"School"'::jsonb, 'string'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'branding.display_name' AND scope_type = 'tenant' AND is_active
);

CREATE TABLE islamiyyah_hifz_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  surah_number INT NOT NULL,
  ayah_from INT NOT NULL,
  ayah_to INT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'in_progress',
  notes TEXT,
  recorded_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT islamiyyah_surah_chk CHECK (surah_number BETWEEN 1 AND 114),
  CONSTRAINT islamiyyah_ayah_chk CHECK (ayah_from > 0 AND ayah_to >= ayah_from),
  CONSTRAINT islamiyyah_status_chk CHECK (status IN ('in_progress', 'memorized', 'revised'))
);

CREATE TABLE exam_papers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  subject_id UUID REFERENCES academic_subjects (id) ON DELETE SET NULL,
  title VARCHAR(255) NOT NULL,
  total_marks INT NOT NULL,
  duration_minutes INT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT exam_papers_marks_chk CHECK (total_marks > 0),
  CONSTRAINT exam_papers_duration_chk CHECK (duration_minutes > 0),
  CONSTRAINT exam_papers_status_chk CHECK (status IN ('draft', 'published', 'locked', 'archived'))
);

CREATE TABLE exam_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID NOT NULL REFERENCES exam_papers (id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  marks INT NOT NULL DEFAULT 1,
  correct_answer TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  CONSTRAINT exam_questions_marks_chk CHECK (marks > 0)
);

CREATE TABLE exam_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID NOT NULL REFERENCES exam_papers (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  score_marks INT NOT NULL,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (paper_id, student_id),
  CONSTRAINT exam_results_score_chk CHECK (score_marks >= 0)
);

CREATE TABLE cbt_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id UUID NOT NULL REFERENCES exam_papers (id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  opens_at TIMESTAMPTZ NOT NULL,
  closes_at TIMESTAMPTZ NOT NULL,
  server_deadline_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  CONSTRAINT cbt_sessions_window_chk CHECK (closes_at > opens_at),
  CONSTRAINT cbt_sessions_status_chk CHECK (status IN ('scheduled', 'open', 'closed'))
);

CREATE TABLE cbt_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES cbt_sessions (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  answers_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  score_marks INT,
  UNIQUE (session_id, student_id)
);

CREATE TABLE lms_courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, code),
  CONSTRAINT lms_courses_status_chk CHECK (status IN ('draft', 'published', 'archived'))
);

CREATE TABLE lms_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES lms_courses (id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  due_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE fee_structures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  frequency VARCHAR(32) NOT NULL DEFAULT 'term',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, code),
  CONSTRAINT fee_structures_amount_chk CHECK (amount_minor >= 0),
  CONSTRAINT fee_structures_freq_chk CHECK (frequency IN ('once', 'term', 'session', 'month'))
);

CREATE TABLE expense_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  submitted_by UUID NOT NULL REFERENCES staff_users (id) ON DELETE RESTRICT,
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  status VARCHAR(32) NOT NULL DEFAULT 'submitted',
  approved_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT expense_amount_chk CHECK (amount_minor > 0),
  CONSTRAINT expense_status_chk CHECK (status IN ('submitted', 'approved', 'rejected', 'paid'))
);

CREATE TABLE communication_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel VARCHAR(16) NOT NULL DEFAULT 'email',
  recipient VARCHAR(320) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  body_text TEXT NOT NULL,
  branding_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(32) NOT NULL DEFAULT 'queued',
  provider_ref VARCHAR(128),
  error_message TEXT,
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  CONSTRAINT communication_channel_chk CHECK (channel IN ('email', 'sms')),
  CONSTRAINT communication_status_chk CHECK (status IN ('queued', 'sent', 'failed'))
);

CREATE TABLE offline_sync_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id VARCHAR(128) NOT NULL,
  submitted_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  payload_json JSONB NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'received',
  accepted_count INT NOT NULL DEFAULT 0,
  rejected_count INT NOT NULL DEFAULT 0,
  rejection_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  CONSTRAINT offline_sync_status_chk CHECK (status IN ('received', 'processed', 'failed'))
);
