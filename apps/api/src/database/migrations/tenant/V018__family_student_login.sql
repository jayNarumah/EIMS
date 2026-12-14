-- Student portal accounts: sign in with admission number (+ password) via family_users.

ALTER TABLE family_users
  ADD COLUMN IF NOT EXISTS account_kind VARCHAR(32) NOT NULL DEFAULT 'guardian',
  ADD COLUMN IF NOT EXISTS linked_student_id UUID REFERENCES students (id) ON DELETE CASCADE;

ALTER TABLE family_users
  DROP CONSTRAINT IF EXISTS family_users_account_kind_chk;

ALTER TABLE family_users
  ADD CONSTRAINT family_users_account_kind_chk CHECK (
    account_kind IN ('guardian', 'student')
  );

ALTER TABLE family_users
  DROP CONSTRAINT IF EXISTS family_users_student_account_chk;

ALTER TABLE family_users
  ADD CONSTRAINT family_users_student_account_chk CHECK (
    (
      account_kind = 'guardian'
      AND linked_student_id IS NULL
    )
    OR (
      account_kind = 'student'
      AND linked_student_id IS NOT NULL
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS family_users_linked_student_uidx
  ON family_users (linked_student_id)
  WHERE linked_student_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS family_users_account_kind_idx
  ON family_users (account_kind);
