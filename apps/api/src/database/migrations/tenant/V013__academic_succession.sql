-- Academic succession: session rollover targets + class-group promotion chains (ACAD-01).

ALTER TABLE academic_sessions
  ADD COLUMN IF NOT EXISTS successor_session_id UUID REFERENCES academic_sessions (id) ON DELETE SET NULL;

ALTER TABLE academic_class_groups
  ADD COLUMN IF NOT EXISTS successor_group_id UUID REFERENCES academic_class_groups (id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'academic_sessions_successor_not_self'
  ) THEN
    ALTER TABLE academic_sessions
      ADD CONSTRAINT academic_sessions_successor_not_self
      CHECK (successor_session_id IS NULL OR successor_session_id <> id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'academic_class_groups_successor_not_self'
  ) THEN
    ALTER TABLE academic_class_groups
      ADD CONSTRAINT academic_class_groups_successor_not_self
      CHECK (successor_group_id IS NULL OR successor_group_id <> id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS academic_sessions_successor_idx
  ON academic_sessions (successor_session_id)
  WHERE successor_session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS academic_class_groups_successor_idx
  ON academic_class_groups (successor_group_id)
  WHERE successor_group_id IS NOT NULL;

INSERT INTO permissions (code, description)
VALUES
  ('academics.promotion.manage', 'Promote enrollments along class-group successors into a target session')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code = 'academics.promotion.manage'
ON CONFLICT DO NOTHING;
