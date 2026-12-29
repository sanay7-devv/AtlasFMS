-- Multi-club metadata, booking cancellation (48h rule), fund requests, and
-- reimbursement bills (mandatory prior approved fund request + 10% safe margin + PNG/JPEG/WebP/PDF receipts).

ALTER TABLE clubs
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'clubs_description_len_check') THEN
    ALTER TABLE clubs ADD CONSTRAINT clubs_description_len_check CHECK (length(description) <= 400);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS clubs_fest_slug_key ON clubs(fest_id, slug) WHERE slug IS NOT NULL;

ALTER TABLE booking_requests DROP CONSTRAINT IF EXISTS booking_requests_status_check;
ALTER TABLE booking_requests
  ADD CONSTRAINT booking_requests_status_check
  CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'));

ALTER TABLE booking_requests
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES users(id);

ALTER TABLE booking_requests DROP CONSTRAINT IF EXISTS booking_requests_decided_check;
-- Preserve original invariant for decided_at/decided_by on approved/rejected, allow pending/cancelled flexibility.
DO $$
BEGIN
  -- Drop legacy unnamed CHECK constraints on (status = 'pending') = (decided_at IS NULL) if present.
  PERFORM 1 FROM pg_constraint
   WHERE conrelid = 'booking_requests'::regclass
     AND contype = 'c'
     AND pg_get_constraintdef(oid) LIKE '%decided_at IS NULL%';
  IF FOUND THEN
    EXECUTE (
      SELECT string_agg(format('ALTER TABLE booking_requests DROP CONSTRAINT %I', conname), '; ')
      FROM pg_constraint
      WHERE conrelid = 'booking_requests'::regclass
        AND contype = 'c'
        AND (pg_get_constraintdef(oid) LIKE '%decided_at IS NULL%'
             OR pg_get_constraintdef(oid) LIKE '%decided_by IS NULL%')
    );
  END IF;
END $$;

ALTER TABLE booking_requests
  ADD CONSTRAINT booking_requests_state_times_check CHECK (
    (status = 'pending' AND decided_at IS NULL AND decided_by IS NULL AND cancelled_at IS NULL)
    OR (status IN ('approved', 'rejected') AND decided_at IS NOT NULL AND decided_by IS NOT NULL AND cancelled_at IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
  );

CREATE TABLE IF NOT EXISTS fund_requests (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  club_id uuid NOT NULL,
  event_id uuid REFERENCES fest_events(id),
  requested_by uuid NOT NULL REFERENCES users(id),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  category text NOT NULL CHECK (category IN ('logistics', 'equipment', 'production', 'hospitality', 'publicity', 'other')),
  purpose text NOT NULL CHECK (length(trim(purpose)) BETWEEN 1 AND 1000),
  requested_paise integer NOT NULL CHECK (requested_paise BETWEEN 100 AND 100000000),
  approved_paise integer CHECK (approved_paise IS NULL OR approved_paise BETWEEN 100 AND 100000000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'disbursed')),
  admin_note text CHECK (admin_note IS NULL OR length(trim(admin_note)) BETWEEN 1 AND 500),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  disbursed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (fest_id, club_id) REFERENCES clubs(fest_id, id),
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK ((status IN ('approved', 'disbursed')) = (approved_paise IS NOT NULL)),
  CHECK (status <> 'rejected' OR (admin_note IS NOT NULL AND length(trim(admin_note)) BETWEEN 1 AND 500))
);

CREATE TABLE IF NOT EXISTS reimbursement_bills (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  club_id uuid NOT NULL,
  fund_request_id uuid NOT NULL REFERENCES fund_requests(id),
  submitted_by uuid NOT NULL REFERENCES users(id),
  vendor_name text NOT NULL CHECK (length(trim(vendor_name)) BETWEEN 1 AND 120),
  bill_number text CHECK (bill_number IS NULL OR length(trim(bill_number)) BETWEEN 1 AND 60),
  bill_date date NOT NULL,
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 100000000),
  receipt_mime text NOT NULL CHECK (receipt_mime IN ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')),
  receipt_data_url text NOT NULL CHECK (
    length(receipt_data_url) <= 1450000
    AND receipt_data_url ~ '^data:(image/(png|jpeg|webp)|application/pdf);base64,[A-Za-z0-9+/=]+$'
  ),
  within_margin boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'rejected', 'reimbursed')),
  admin_note text CHECK (admin_note IS NULL OR length(trim(admin_note)) BETWEEN 1 AND 500),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  reimbursed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (fest_id, club_id) REFERENCES clubs(fest_id, id),
  CHECK ((status = 'submitted') = (decided_at IS NULL))
);

CREATE INDEX IF NOT EXISTS fund_requests_club_idx ON fund_requests(fest_id, club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS fund_requests_status_idx ON fund_requests(fest_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS reimbursement_bills_fund_idx ON reimbursement_bills(fund_request_id, status);
CREATE INDEX IF NOT EXISTS reimbursement_bills_club_idx ON reimbursement_bills(fest_id, club_id, created_at DESC);
CREATE INDEX IF NOT EXISTS reimbursement_bills_status_idx ON reimbursement_bills(fest_id, status, created_at DESC);
