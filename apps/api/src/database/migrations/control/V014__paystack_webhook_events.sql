CREATE TABLE IF NOT EXISTS paystack_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  reference TEXT,
  tenant_id UUID,
  status TEXT NOT NULL DEFAULT 'received',
  signature_ok BOOLEAN NOT NULL DEFAULT FALSE,
  payload_json JSONB NOT NULL,
  error_message TEXT,
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT paystack_webhook_events_event_key_uq UNIQUE (event_key)
);

CREATE INDEX IF NOT EXISTS paystack_webhook_events_reference_idx
  ON paystack_webhook_events (reference);

CREATE INDEX IF NOT EXISTS paystack_webhook_events_tenant_idx
  ON paystack_webhook_events (tenant_id);

CREATE TABLE IF NOT EXISTS payment_reference_index (
  reference TEXT PRIMARY KEY,
  tenant_id UUID NOT NULL,
  kind TEXT NOT NULL DEFAULT 'fee',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS payment_reference_index_tenant_idx
  ON payment_reference_index (tenant_id);
