-- AUTH-02: custom role templates + manage permission.
ALTER TABLE roles
  ADD COLUMN IF NOT EXISTS is_custom BOOLEAN NOT NULL DEFAULT FALSE;

INSERT INTO permissions (code, description)
VALUES
  ('hr.roles.manage', 'Create and edit custom role templates')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('school_super_admin')
  AND p.code = 'hr.roles.manage'
  AND NOT EXISTS (
    SELECT 1 FROM role_permissions rp
    WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
