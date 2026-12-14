-- Branch admins need checkout initiate + verify so cash desk online settle works
-- without relying solely on webhooks (local/dev often has no public webhook URL).

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'branch_admin'
  AND p.code IN ('fees.checkout.initiate', 'fees.checkout.verify')
ON CONFLICT DO NOTHING;
