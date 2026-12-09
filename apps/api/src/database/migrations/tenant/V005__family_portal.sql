-- Family portal: verified guardian accounts linked to students (FAM-01 foundation).

CREATE TABLE family_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(320) NOT NULL UNIQUE,
  display_name VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT family_users_status_chk CHECK (status IN ('active', 'disabled'))
);

CREATE TABLE family_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES family_users (id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT,
  ip INET
);

CREATE INDEX family_sessions_user_idx ON family_sessions (user_id);

CREATE TABLE family_student_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_user_id UUID NOT NULL REFERENCES family_users (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES students (id) ON DELETE CASCADE,
  guardian_id UUID REFERENCES guardians (id) ON DELETE SET NULL,
  relationship VARCHAR(64) NOT NULL DEFAULT 'guardian',
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES staff_users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT family_student_links_unique UNIQUE (family_user_id, student_id)
);

CREATE INDEX family_student_links_student_idx ON family_student_links (student_id);

INSERT INTO permissions (code, description)
VALUES
  ('family.access.grant', 'Grant family portal access to verified guardians'),
  ('family.access.view', 'View family portal access grants')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code IN ('family.access.grant', 'family.access.view')
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
INNER JOIN permissions p ON p.code IN ('family.access.view', 'family.access.grant')
WHERE r.code = 'branch_admin'
ON CONFLICT DO NOTHING;
