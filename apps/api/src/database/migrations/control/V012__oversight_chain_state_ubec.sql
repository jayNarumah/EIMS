-- Proper education chain: Federal MoE → State MoE → UBEC → ZSUBEB → LGEA → Schools.
-- Parents manage descendants; school tenant scopes attach at LGEA (and cascade upward).

UPDATE oversight_organisations SET hierarchy_rank = 10 WHERE code = 'fmoe';
UPDATE oversight_organisations SET hierarchy_rank = 20 WHERE code = 'moe-zamfara';
UPDATE oversight_organisations SET hierarchy_rank = 30 WHERE code = 'ubec-zamfara';
UPDATE oversight_organisations SET hierarchy_rank = 40 WHERE code = 'zsubeb';
UPDATE oversight_organisations SET hierarchy_rank = 50 WHERE code LIKE 'lgea-%';
UPDATE oversight_organisations SET hierarchy_rank = 90 WHERE code = 'educate-zamfara';

-- Federal MoE → State MoE
UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code = 'moe-zamfara'
  AND parent.code = 'fmoe';

-- State MoE → UBEC (state manages UBEC desk)
UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code = 'ubec-zamfara'
  AND parent.code = 'moe-zamfara';

-- UBEC → ZSUBEB
UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code = 'zsubeb'
  AND parent.code = 'ubec-zamfara';

-- ZSUBEB → LGEAs
UPDATE oversight_organisations child
SET parent_organisation_id = parent.id
FROM oversight_organisations parent
WHERE child.code LIKE 'lgea-%'
  AND parent.code = 'zsubeb';

-- Schools are scoped at LGEA; strip direct tenant links from higher government orgs
-- so access is inherited through the hierarchy (INV-13).
DELETE FROM oversight_org_tenant_scopes s
USING oversight_organisations o
WHERE s.organisation_id = o.id
  AND o.org_type = 'government'
  AND o.code IN ('fmoe', 'moe-zamfara', 'ubec-zamfara', 'zsubeb');
