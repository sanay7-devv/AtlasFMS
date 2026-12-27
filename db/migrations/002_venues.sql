CREATE TABLE venues (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  name text NOT NULL,
  location text NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  equipment text[] NOT NULL DEFAULT '{}',
  UNIQUE(fest_id,id),
  UNIQUE(fest_id,name)
);
CREATE TABLE booking_requests (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL,
  venue_id uuid NOT NULL,
  club_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES users(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  purpose text NOT NULL CHECK (length(trim(purpose)) BETWEEN 1 AND 160),
  headcount integer NOT NULL CHECK (headcount > 0),
  requirements text NOT NULL DEFAULT '' CHECK (length(requirements) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES users(id),
  rejection_reason text CHECK (length(trim(rejection_reason)) BETWEEN 1 AND 500),
  FOREIGN KEY (fest_id,venue_id) REFERENCES venues(fest_id,id),
  FOREIGN KEY (fest_id,club_id) REFERENCES clubs(fest_id,id),
  CHECK (ends_at > starts_at),
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK ((status = 'pending') = (decided_by IS NULL)),
  CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL))
);
CREATE INDEX booking_approved_venue_time ON booking_requests(fest_id,venue_id,starts_at,ends_at) WHERE status='approved';
CREATE INDEX booking_club_history ON booking_requests(fest_id,club_id,created_at DESC);
CREATE INDEX booking_admin_queue ON booking_requests(fest_id,status,created_at DESC);

