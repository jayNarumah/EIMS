-- Education oversight hierarchy: Ministry of Education above SUBEB / LGEA (INV-13).

ALTER TABLE oversight_organisations
  ADD COLUMN IF NOT EXISTS parent_organisation_id UUID REFERENCES oversight_organisations (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS hierarchy_rank INT NOT NULL DEFAULT 100;

INSERT INTO oversight_organisations (org_type, code, name, jurisdiction_code, programme_code, active, hierarchy_rank)
VALUES
  ('government', 'fmoe', 'Federal Ministry of Education', 'NG', NULL, TRUE, 10),
  ('government', 'moe-zamfara', 'Zamfara State Ministry of Education', 'NG-ZA', NULL, TRUE, 20)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  jurisdiction_code = EXCLUDED.jurisdiction_code,
  programme_code = EXCLUDED.programme_code,
  org_type = EXCLUDED.org_type,
  active = TRUE,
  hierarchy_rank = EXCLUDED.hierarchy_rank;

UPDATE oversight_organisations SET hierarchy_rank = 30, active = TRUE WHERE code = 'ubec-zamfara';
UPDATE oversight_organisations SET hierarchy_rank = 40, active = TRUE WHERE code = 'zsubeb';
UPDATE oversight_organisations SET hierarchy_rank = 50, active = TRUE WHERE code LIKE 'lgea-%';
UPDATE oversight_organisations SET hierarchy_rank = 90, active = TRUE WHERE code = 'educate-zamfara';

-- Prefer State → UBEC → ZSUBEB → LGEA (V012 re-asserts for existing DBs).
UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code = 'moe-zamfara'
  AND parent.code = 'fmoe';

UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code = 'ubec-zamfara'
  AND parent.code = 'moe-zamfara';

UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code = 'zsubeb'
  AND parent.code = 'ubec-zamfara';

UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code LIKE 'lgea-%'
  AND parent.code = 'zsubeb';
