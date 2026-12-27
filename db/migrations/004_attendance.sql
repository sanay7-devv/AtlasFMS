CREATE TABLE guests (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  created_by uuid NOT NULL REFERENCES users(id),
  request_id uuid NOT NULL,
  alias text NOT NULL CHECK(length(alias) BETWEEN 1 AND 80),
  event_name text NOT NULL CHECK(length(event_name) BETWEEN 1 AND 100),
  venue_id uuid NOT NULL,
  reporting_at timestamptz NOT NULL,
  event_at timestamptz NOT NULL CHECK(event_at>=reporting_at),
  logistics text NOT NULL CHECK(length(logistics)<=500),
  invite_hash char(64) NOT NULL UNIQUE,
  invite_encrypted text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(fest_id,venue_id) REFERENCES venues(fest_id,id),
  UNIQUE(fest_id,id), UNIQUE(fest_id,created_by,request_id)
);
CREATE TABLE entry_passes (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  attendee_id uuid REFERENCES users(id),
  guest_id uuid,
  token_hash char(64) NOT NULL UNIQUE,
  token_encrypted text NOT NULL,
  valid_from timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK(expires_at>valid_from),
  FOREIGN KEY(fest_id,guest_id) REFERENCES guests(fest_id,id),
  CHECK((attendee_id IS NULL) <> (guest_id IS NULL)),
  UNIQUE(fest_id,id), UNIQUE(fest_id,attendee_id), UNIQUE(fest_id,guest_id)
);
CREATE TABLE checkins (
  pass_id uuid PRIMARY KEY,
  fest_id uuid NOT NULL,
  gate_user_id uuid NOT NULL REFERENCES users(id),
  request_id uuid NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(fest_id,pass_id) REFERENCES entry_passes(fest_id,id),
  UNIQUE(fest_id,gate_user_id,request_id)
);
CREATE INDEX guest_fest_reporting ON guests(fest_id,reporting_at);
CREATE INDEX pass_fest ON entry_passes(fest_id);
CREATE INDEX checkins_fest_time ON checkins(fest_id,checked_at DESC);
