-- Add venue codes, club event proposal / admin publish lifecycle, prize pools, and multi-day event slots.

ALTER TABLE venues
  ADD COLUMN IF NOT EXISTS code text;

UPDATE venues SET code = 'AUD-A' WHERE id = '00000000-0000-4000-8000-000000000031' AND code IS NULL;
UPDATE venues SET code = 'SR-A'  WHERE id = '00000000-0000-4000-8000-000000000032' AND code IS NULL;
UPDATE venues SET code = 'ST-2'  WHERE id = '00000000-0000-4000-8000-000000000033' AND code IS NULL;

ALTER TABLE fest_events
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS club_id uuid REFERENCES clubs(id),
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS prize_pool_paise integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS venue_id uuid REFERENCES venues(id),
  ADD COLUMN IF NOT EXISTS booking_request_id uuid REFERENCES booking_requests(id),
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS decided_by uuid REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;

ALTER TABLE fest_events DROP CONSTRAINT IF EXISTS fest_events_status_check;
ALTER TABLE fest_events
  ADD CONSTRAINT fest_events_status_check
  CHECK (status IN ('draft','pending','published','rejected'));

ALTER TABLE fest_events DROP CONSTRAINT IF EXISTS fest_events_prize_pool_check;
ALTER TABLE fest_events
  ADD CONSTRAINT fest_events_prize_pool_check
  CHECK (prize_pool_paise BETWEEN 0 AND 100000000);

ALTER TABLE fest_events DROP CONSTRAINT IF EXISTS fest_events_rejection_reason_check;
ALTER TABLE fest_events
  ADD CONSTRAINT fest_events_rejection_reason_check
  CHECK (status <> 'rejected' OR (rejection_reason IS NOT NULL AND length(trim(rejection_reason)) BETWEEN 1 AND 500));

-- Multi-day / multi-venue slots belonging to a single event.
-- Prevents a multi-day competition from locking a venue overnight.
CREATE TABLE IF NOT EXISTS event_slots (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  event_id uuid NOT NULL REFERENCES fest_events(id) ON DELETE CASCADE,
  venue_id uuid REFERENCES venues(id),
  booking_request_id uuid REFERENCES booking_requests(id),
  day_label text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS event_slots_event_idx ON event_slots(event_id, starts_at);
CREATE INDEX IF NOT EXISTS fest_events_status_idx ON fest_events(fest_id, status, starts_at);
CREATE INDEX IF NOT EXISTS fest_events_club_idx ON fest_events(fest_id, club_id, created_at DESC);
