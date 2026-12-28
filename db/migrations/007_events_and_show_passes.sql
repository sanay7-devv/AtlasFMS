-- Add separate outsider role, event/show passes, and mock wallet event_pass ledger kind.
ALTER TABLE role_memberships DROP CONSTRAINT IF EXISTS role_memberships_role_check;
ALTER TABLE role_memberships
  ADD CONSTRAINT role_memberships_role_check
  CHECK (role IN ('attendee','outsider','organiser','vendor','gate','admin'));

ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries
  ADD CONSTRAINT wallet_entries_kind_check
  CHECK (kind IN ('topup','coupon_issued','event_pass'));

CREATE TABLE IF NOT EXISTS fest_events (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  category text NOT NULL CHECK (category IN ('event','proshow','comedy')),
  venue_name text NOT NULL CHECK (length(venue_name) BETWEEN 1 AND 120),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  student_fee_paise integer NOT NULL DEFAULT 0 CHECK (student_fee_paise BETWEEN 0 AND 1000000),
  outsider_fee_paise integer NOT NULL DEFAULT 0 CHECK (outsider_fee_paise BETWEEN 0 AND 1000000),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 50000),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

CREATE TABLE IF NOT EXISTS event_passes (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  event_id uuid NOT NULL REFERENCES fest_events(id),
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL CHECK (status IN ('confirmed','waitlisted')),
  fee_paid_paise integer NOT NULL DEFAULT 0 CHECK (fee_paid_paise BETWEEN 0 AND 1000000),
  token_hash char(64) UNIQUE,
  token_encrypted text,
  checked_at timestamptz,
  checked_by uuid REFERENCES users(id),
  request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (event_id, user_id),
  UNIQUE (user_id, request_id),
  CHECK ((status = 'confirmed') = (token_hash IS NOT NULL AND token_encrypted IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS event_passes_event_status ON event_passes(event_id, status, created_at);
CREATE INDEX IF NOT EXISTS event_passes_owner ON event_passes(fest_id, user_id, created_at DESC);

-- Synthetic seed events for the default demo fest (non-destructive).
INSERT INTO fest_events (id, fest_id, title, category, venue_name, starts_at, ends_at, student_fee_paise, outsider_fee_paise, capacity)
VALUES
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'Battle of Bands', 'event', 'Main Amphitheatre', '2027-02-13T15:00:00+05:30', '2027-02-13T18:00:00+05:30', 0, 19900, 120),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'CodeSprint Finals', 'event', 'Auditorium Hall A', '2027-02-14T10:00:00+05:30', '2027-02-14T13:30:00+05:30', 0, 9900, 80),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'Star Night Proshow', 'proshow', 'Festival Arena Ground', '2027-02-14T19:00:00+05:30', '2027-02-14T22:30:00+05:30', 29900, 59900, 200),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000001', 'Stand-Up Comedy Night', 'comedy', 'Open Air Stage', '2027-02-15T18:30:00+05:30', '2027-02-15T20:30:00+05:30', 14900, 29900, 150)
ON CONFLICT (id) DO NOTHING;
