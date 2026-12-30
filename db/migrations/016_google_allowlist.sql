-- Live Google sign-in allowlist for role-aware workspace access.
-- Raw Gmail addresses are not stored; lookup uses SHA-256 of the normalized lowercase email,
-- and email_hint stores a masked hint for Admin UI management.

CREATE TABLE IF NOT EXISTS google_allowlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fest_id uuid NOT NULL REFERENCES fests(id),
  email_hash char(64) NOT NULL,
  email_hint text NOT NULL CHECK (length(email_hint) BETWEEN 3 AND 120),
  label text CHECK (label IS NULL OR length(label) <= 80),
  role text NOT NULL CHECK (role IN ('attendee', 'outsider', 'organiser', 'vendor')),
  club_id uuid,
  vendor_id uuid,
  is_blocked boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fest_id, email_hash),
  FOREIGN KEY (fest_id, club_id) REFERENCES clubs(fest_id, id),
  FOREIGN KEY (fest_id, vendor_id) REFERENCES vendors(fest_id, id),
  CHECK ((role = 'organiser') = (club_id IS NOT NULL)),
  CHECK ((role = 'vendor') = (vendor_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS google_allowlist_fest_role ON google_allowlist(fest_id, role, created_at DESC);
