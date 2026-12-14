-- Expanded student/staff enrolment profiles + disability tracking for inclusive reports.

ALTER TABLE students
  ADD COLUMN IF NOT EXISTS nationality VARCHAR(64) NOT NULL DEFAULT 'Nigerian',
  ADD COLUMN IF NOT EXISTS state_of_origin_code VARCHAR(16),
  ADD COLUMN IF NOT EXISTS lga_of_origin VARCHAR(128),
  ADD COLUMN IF NOT EXISTS address_line TEXT,
  ADD COLUMN IF NOT EXISTS religion VARCHAR(64),
  ADD COLUMN IF NOT EXISTS blood_group VARCHAR(8),
  ADD COLUMN IF NOT EXISTS has_disability BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS disability_category VARCHAR(32),
  ADD COLUMN IF NOT EXISTS disability_notes TEXT;

ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_disability_category_chk;

ALTER TABLE students
  ADD CONSTRAINT students_disability_category_chk CHECK (
    disability_category IS NULL
    OR disability_category IN (
      'visual', 'hearing', 'physical', 'intellectual', 'speech', 'multiple', 'other', 'unspecified'
    )
  );

ALTER TABLE students
  DROP CONSTRAINT IF EXISTS students_blood_group_chk;

ALTER TABLE students
  ADD CONSTRAINT students_blood_group_chk CHECK (
    blood_group IS NULL
    OR blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
  );

CREATE INDEX IF NOT EXISTS students_disability_idx
  ON students (has_disability)
  WHERE has_disability = TRUE;

ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS gender VARCHAR(32) NOT NULL DEFAULT 'unspecified',
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS staff_category VARCHAR(32) NOT NULL DEFAULT 'teaching',
  ADD COLUMN IF NOT EXISTS job_title VARCHAR(128),
  ADD COLUMN IF NOT EXISTS has_disability BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS disability_category VARCHAR(32),
  ADD COLUMN IF NOT EXISTS disability_notes TEXT;

ALTER TABLE staff_users
  DROP CONSTRAINT IF EXISTS staff_users_gender_chk;

ALTER TABLE staff_users
  ADD CONSTRAINT staff_users_gender_chk CHECK (
    gender IN ('female', 'male', 'other', 'unspecified')
  );

ALTER TABLE staff_users
  DROP CONSTRAINT IF EXISTS staff_users_staff_category_chk;

ALTER TABLE staff_users
  ADD CONSTRAINT staff_users_staff_category_chk CHECK (
    staff_category IN ('teaching', 'non_teaching')
  );

ALTER TABLE staff_users
  DROP CONSTRAINT IF EXISTS staff_users_disability_category_chk;

ALTER TABLE staff_users
  ADD CONSTRAINT staff_users_disability_category_chk CHECK (
    disability_category IS NULL
    OR disability_category IN (
      'visual', 'hearing', 'physical', 'intellectual', 'speech', 'multiple', 'other', 'unspecified'
    )
  );

CREATE INDEX IF NOT EXISTS staff_users_disability_idx
  ON staff_users (has_disability)
  WHERE has_disability = TRUE;

ALTER TABLE guardians
  ADD COLUMN IF NOT EXISTS address_line TEXT;
