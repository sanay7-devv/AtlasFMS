CREATE TABLE announcements (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  author_id uuid REFERENCES users(id) ON DELETE SET NULL,
  tag text NOT NULL CHECK (length(btrim(tag)) BETWEEN 2 AND 16),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 5 AND 70),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 12 AND 200),
  tone text NOT NULL DEFAULT 'info' CHECK (tone IN ('info', 'highlight', 'warning')),
  target_roles text[] NOT NULL CHECK (
    cardinality(target_roles) >= 1
    AND target_roles <@ ARRAY['attendee', 'outsider', 'vendor', 'gate']::text[]
  ),
  target_page text CHECK (
    target_page IS NULL OR target_page IN (
      'home', 'events', 'wallet', 'pass', 'scan', 'sales', 'gate', 'proshow', 'comedy', 'attendance'
    )
  ),
  pinned boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT true,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX announcements_feed_idx
  ON announcements (fest_id, published, pinned DESC, COALESCE(published_at, updated_at) DESC);
