INSERT INTO settings (key, scope_type, value_json, value_type)
SELECT
  'fees.paystack_channels',
  'tenant',
  '["card","bank","ussd","bank_transfer","qr","mobile_money"]'::jsonb,
  'json'
WHERE NOT EXISTS (
  SELECT 1 FROM settings WHERE key = 'fees.paystack_channels' AND scope_type = 'tenant' AND is_active
);
