-- Staff self check-in / check-out (ATT-01). Every staff member signs themselves.

INSERT INTO permissions (code, description)
VALUES
  ('attendance.self.checkin', 'Staff self check-in with live location'),
  ('attendance.self.checkout', 'Staff self check-out with live location')
ON CONFLICT (code) DO NOTHING;

-- Every role can sign their own attendance.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE p.code IN ('attendance.self.checkin', 'attendance.self.checkout')
ON CONFLICT DO NOTHING;
