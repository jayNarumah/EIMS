-- Typed agency kinds + cascading create permission (INV-17 / GEO-01).
-- Chain: federal_moe → state_moe → ubec → subeb → lgea (schools attach at LGEA).

ALTER TABLE oversight_organisations
  ADD COLUMN IF NOT EXISTS agency_kind TEXT NOT NULL DEFAULT 'other';

UPDATE oversight_organisations
SET agency_kind = CASE hierarchy_rank
  WHEN 10 THEN 'federal_moe'
  WHEN 20 THEN 'state_moe'
  WHEN 30 THEN 'ubec'
  WHEN 40 THEN 'subeb'
  WHEN 50 THEN 'lgea'
  WHEN 90 THEN 'ngo'
  ELSE agency_kind
END
WHERE agency_kind = 'other' OR agency_kind IS NULL OR agency_kind = '';

-- Prefer code heuristics when rank alone is ambiguous.
UPDATE oversight_organisations SET agency_kind = 'federal_moe' WHERE code = 'fmoe';
UPDATE oversight_organisations SET agency_kind = 'state_moe' WHERE code LIKE 'moe-%';
UPDATE oversight_organisations SET agency_kind = 'ubec' WHERE code LIKE 'ubec-%';
UPDATE oversight_organisations SET agency_kind = 'subeb' WHERE code = 'zsubeb' OR code LIKE '%subeb%';
UPDATE oversight_organisations SET agency_kind = 'lgea' WHERE code LIKE 'lgea-%';
UPDATE oversight_organisations SET agency_kind = 'ngo' WHERE org_type = 'ngo';

ALTER TABLE oversight_organisations
  DROP CONSTRAINT IF EXISTS oversight_organisations_agency_kind_chk;

ALTER TABLE oversight_organisations
  ADD CONSTRAINT oversight_organisations_agency_kind_chk CHECK (
    agency_kind IN ('federal_moe', 'state_moe', 'ubec', 'subeb', 'lgea', 'ngo', 'other')
  );

INSERT INTO platform_permissions (code, description)
VALUES
  ('oversight.orgs.create', 'Create child oversight organisations under managed parents')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
CROSS JOIN platform_permissions p
WHERE r.code IN ('platform_owner', 'oversight_officer')
  AND p.code = 'oversight.orgs.create'
ON CONFLICT DO NOTHING;
