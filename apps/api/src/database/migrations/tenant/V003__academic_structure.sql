-- Academic structure: sessions, sections, class groups, classes (branch-scoped), subjects.
-- Class/section/group names are tenant-defined — never hardcoded.

CREATE TABLE academic_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'planned',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_sessions_code_unique UNIQUE (code),
  CONSTRAINT academic_sessions_status_chk CHECK (status IN ('planned', 'active', 'closed', 'archived')),
  CONSTRAINT academic_sessions_dates_chk CHECK (ends_on >= starts_on)
);

CREATE TABLE academic_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_sections_code_unique UNIQUE (code),
  CONSTRAINT academic_sections_status_chk CHECK (status IN ('active', 'inactive', 'archived'))
);

CREATE TABLE academic_class_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id UUID NOT NULL REFERENCES academic_sections (id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_class_groups_status_chk CHECK (status IN ('active', 'inactive', 'archived')),
  CONSTRAINT academic_class_groups_section_code_unique UNIQUE (section_id, code)
);

CREATE TABLE academic_subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_subjects_code_unique UNIQUE (code),
  CONSTRAINT academic_subjects_status_chk CHECK (status IN ('active', 'inactive', 'archived'))
);

CREATE TABLE academic_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE RESTRICT,
  section_id UUID NOT NULL REFERENCES academic_sections (id) ON DELETE RESTRICT,
  class_group_id UUID REFERENCES academic_class_groups (id) ON DELETE SET NULL,
  session_id UUID NOT NULL REFERENCES academic_sessions (id) ON DELETE RESTRICT,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  capacity INT,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_classes_status_chk CHECK (status IN ('active', 'inactive', 'archived')),
  CONSTRAINT academic_classes_capacity_chk CHECK (capacity IS NULL OR capacity > 0),
  CONSTRAINT academic_classes_branch_session_code_unique UNIQUE (branch_id, session_id, code)
);

CREATE INDEX academic_classes_branch_idx ON academic_classes (branch_id);
CREATE INDEX academic_classes_session_idx ON academic_classes (session_id);
CREATE INDEX academic_classes_section_idx ON academic_classes (section_id);

CREATE TABLE academic_class_subjects (
  class_id UUID NOT NULL REFERENCES academic_classes (id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES academic_subjects (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (class_id, subject_id)
);

INSERT INTO permissions (code, description)
VALUES
  ('academics.structure.view', 'View academic structure catalogue'),
  ('academics.structure.manage', 'Manage sessions, sections, groups, subjects'),
  ('academics.classes.view', 'View branch-scoped classes'),
  ('academics.classes.manage', 'Create and update branch-scoped classes')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN (
    'academics.structure.view',
    'academics.structure.manage',
    'academics.classes.view',
    'academics.classes.manage'
  )
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p ON p.code IN (
  'academics.structure.view',
  'academics.classes.view',
  'academics.classes.manage'
)
WHERE r.code = 'branch_admin'
ON CONFLICT DO NOTHING;
