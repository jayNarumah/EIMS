-- Bind platform users to oversight organisations (INV-13 actor binding).

CREATE TABLE oversight_org_members (
  organisation_id UUID NOT NULL REFERENCES oversight_organisations (id) ON DELETE CASCADE,
  platform_user_id UUID NOT NULL REFERENCES platform_users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (organisation_id, platform_user_id)
);

CREATE INDEX oversight_org_members_user_idx ON oversight_org_members (platform_user_id);

INSERT INTO platform_permissions (code, description)
VALUES
  ('oversight.orgs.manage', 'Manage oversight organisation membership')
ON CONFLICT (code) DO NOTHING;

INSERT INTO platform_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM platform_roles r
CROSS JOIN platform_permissions p
WHERE r.code = 'platform_owner'
  AND p.code = 'oversight.orgs.manage'
ON CONFLICT DO NOTHING;

-- Bind existing platform_owner users to seeded oversight organisations.
INSERT INTO oversight_org_members (organisation_id, platform_user_id)
SELECT o.id, u.id
FROM oversight_organisations o
CROSS JOIN platform_users u
INNER JOIN platform_user_roles ur ON ur.user_id = u.id
INNER JOIN platform_roles r ON r.id = ur.role_id AND r.code = 'platform_owner'
WHERE u.status = 'active'
ON CONFLICT DO NOTHING;
