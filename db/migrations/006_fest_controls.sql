-- Add admin-controlled fest window closure and crowd-control entry pause.
-- Extend the default demo fest through 28 Feb 2027 so hackathon evaluation
-- works across January and February without resetting existing data.
ALTER TABLE fests
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS entry_paused_at timestamptz;

UPDATE fests
SET ends_at = '2027-02-28T00:00:00+05:30'
WHERE id = '00000000-0000-4000-8000-000000000001'
  AND ends_at < '2027-02-28T00:00:00+05:30';
