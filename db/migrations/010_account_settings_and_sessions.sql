-- Account settings: editable personal profile (bio, safe raster avatar),
-- session tracking metadata, and per-user audit history index.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS bio text,
  ADD COLUMN IF NOT EXISTS avatar_data_url text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_bio_len_check'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_bio_len_check CHECK (bio IS NULL OR length(bio) <= 160);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_avatar_data_url_check'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_avatar_data_url_check CHECK (
        avatar_data_url IS NULL
        OR (
          length(avatar_data_url) <= 220000
          AND avatar_data_url ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'
        )
      );
  END IF;
END $$;

ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS device_label text NOT NULL DEFAULT 'Unknown device',
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS sessions_id_key ON sessions(id);
CREATE INDEX IF NOT EXISTS sessions_user_active ON sessions(user_id, expires_at DESC);
CREATE INDEX IF NOT EXISTS audit_events_actor_occurred ON audit_events(actor_id, occurred_at DESC);
