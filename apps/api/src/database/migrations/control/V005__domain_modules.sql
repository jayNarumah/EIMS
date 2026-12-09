INSERT INTO plan_entitlements (plan_id, feature_key, limit_value)
SELECT p.id, e.feature_key, e.limit_value
FROM plans p
CROSS JOIN (
  VALUES
    ('modules.islamiyyah', NULL::int),
    ('modules.exams', NULL::int),
    ('modules.cbt', NULL::int),
    ('modules.lms', NULL::int),
    ('modules.expenses', NULL::int),
    ('modules.comms', NULL::int),
    ('modules.offline', NULL::int)
) AS e(feature_key, limit_value)
WHERE p.code IN ('starter', 'professional', 'enterprise', 'pay_once')
ON CONFLICT (plan_id, feature_key) DO NOTHING;
