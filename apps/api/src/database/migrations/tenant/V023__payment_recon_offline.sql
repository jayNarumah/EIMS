-- INV-11: link fee payments to intents/provider refs for reconciliation.
ALTER TABLE fee_payments
  ADD COLUMN IF NOT EXISTS payment_intent_id UUID REFERENCES payment_intents (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS provider_reference VARCHAR(128),
  ADD COLUMN IF NOT EXISTS journal_entry_id UUID REFERENCES gl_journal_entries (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS fee_payments_provider_reference_uq
  ON fee_payments (provider_reference)
  WHERE provider_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS fee_payments_intent_idx
  ON fee_payments (payment_intent_id);

-- INV-10: offline attendance idempotency.
ALTER TABLE attendance_events
  ADD COLUMN IF NOT EXISTS client_record_id VARCHAR(128);

CREATE UNIQUE INDEX IF NOT EXISTS attendance_events_client_record_uq
  ON attendance_events (client_record_id)
  WHERE client_record_id IS NOT NULL;
