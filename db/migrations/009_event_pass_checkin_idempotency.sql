-- Persist idempotency keys on show/event pass check-ins so network-timeout retries return the original receipt.
ALTER TABLE event_passes
  ADD COLUMN IF NOT EXISTS checked_request_id uuid;
