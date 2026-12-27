CREATE TABLE fests (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  CHECK (ends_at > starts_at)
);
CREATE TABLE clubs (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  name text NOT NULL,
  UNIQUE (fest_id, name),
  UNIQUE (fest_id, id)
);
CREATE TABLE vendors (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  name text NOT NULL,
  UNIQUE (fest_id, name),
  UNIQUE (fest_id, id)
);
CREATE TABLE users (
  id uuid PRIMARY KEY,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 80),
  email text UNIQUE NOT NULL CHECK (email = lower(email) AND email LIKE '%@example.test'),
  created_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz
);
CREATE TABLE identities (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('password','google')),
  subject text NOT NULL,
  password_hash text,
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider),
  CHECK ((provider = 'password') = (password_hash IS NOT NULL))
);
CREATE TABLE role_memberships (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  fest_id uuid NOT NULL REFERENCES fests(id),
  role text NOT NULL CHECK (role IN ('attendee','organiser','vendor','gate','admin')),
  club_id uuid,
  vendor_id uuid,
  FOREIGN KEY (fest_id, club_id) REFERENCES clubs(fest_id,id),
  FOREIGN KEY (fest_id, vendor_id) REFERENCES vendors(fest_id,id),
  CHECK ((role = 'organiser') = (club_id IS NOT NULL)),
  CHECK ((role = 'vendor') = (vendor_id IS NOT NULL))
);
CREATE TABLE sessions (
  token_hash char(64) PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);
CREATE INDEX sessions_expires ON sessions(expires_at);
CREATE TABLE oauth_states (
  state_hash char(64) PRIMARY KEY,
  verifier text NOT NULL,
  nonce text NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
