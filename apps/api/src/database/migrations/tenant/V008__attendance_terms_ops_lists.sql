-- Phase 4/5 dependency-ready: geofence zones, academic terms, list indexes.

CREATE TABLE academic_terms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES academic_sessions (id) ON DELETE CASCADE,
  code VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  starts_on DATE NOT NULL,
  ends_on DATE NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'planned',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT academic_terms_session_code_unique UNIQUE (session_id, code),
  CONSTRAINT academic_terms_dates_chk CHECK (ends_on >= starts_on),
  CONSTRAINT academic_terms_status_chk CHECK (status IN ('planned', 'active', 'closed'))
);

CREATE INDEX academic_terms_session_idx ON academic_terms (session_id);

CREATE TABLE attendance_geofence_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES branches (id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  latitude NUMERIC(10, 7) NOT NULL,
  longitude NUMERIC(10, 7) NOT NULL,
  radius_meters INT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT attendance_geofence_radius_chk CHECK (radius_meters > 0 AND radius_meters <= 50000),
  CONSTRAINT attendance_geofence_lat_chk CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT attendance_geofence_lng_chk CHECK (longitude BETWEEN -180 AND 180)
);

CREATE INDEX attendance_geofence_branch_idx ON attendance_geofence_zones (branch_id) WHERE active;

CREATE INDEX fee_invoices_branch_idx ON fee_invoices (branch_id, issued_on DESC);
CREATE INDEX payroll_runs_branch_idx ON payroll_runs (branch_id, created_at DESC);
CREATE INDEX gl_journal_entries_branch_idx ON gl_journal_entries (branch_id, posted_on DESC);

INSERT INTO permissions (code, description)
VALUES
  ('attendance.zones.configure', 'Configure attendance geofence zones')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'school_super_admin'
  AND p.code = 'attendance.zones.configure'
ON CONFLICT DO NOTHING;
