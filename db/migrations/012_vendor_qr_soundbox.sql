-- Replace student-shows-coupon UI flow with Vendor-displayed QR (static stall + single-use order QR)
-- and Paytm-style Soundbox payment polling. Historical coupons/coupon_redemptions remain untouched.
ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries
  ADD CONSTRAINT wallet_entries_kind_check
  CHECK (kind IN (
    'topup',
    'coupon_issued',
    'event_pass',
    'transfer_out',
    'transfer_in',
    'transfer_reversal_out',
    'transfer_reversal_in',
    'vendor_payment'
  ));

CREATE TABLE IF NOT EXISTS vendor_payment_qrs (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  vendor_id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('static', 'order')),
  amount_paise integer CHECK (amount_paise BETWEEN 100 AND 1000000),
  note text CHECK (note IS NULL OR length(note) <= 120),
  token_hash char(64) NOT NULL UNIQUE,
  token_encrypted text NOT NULL,
  expires_at timestamptz,
  paid_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (fest_id, vendor_id) REFERENCES vendors(fest_id, id),
  CHECK ((mode = 'order') = (amount_paise IS NOT NULL AND expires_at IS NOT NULL)),
  CHECK (expires_at IS NULL OR expires_at > created_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS vendor_payment_qrs_one_static
  ON vendor_payment_qrs (fest_id, vendor_id)
  WHERE mode = 'static';

CREATE TABLE IF NOT EXISTS vendor_payments (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  vendor_id uuid NOT NULL,
  payer_id uuid NOT NULL REFERENCES users(id),
  qr_id uuid NOT NULL REFERENCES vendor_payment_qrs(id),
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 1000000),
  request_id uuid NOT NULL,
  note text CHECK (note IS NULL OR length(note) <= 120),
  paid_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (fest_id, vendor_id) REFERENCES vendors(fest_id, id),
  UNIQUE (fest_id, payer_id, request_id)
);

CREATE INDEX IF NOT EXISTS vendor_payments_soundbox
  ON vendor_payments (fest_id, vendor_id, paid_at DESC, id DESC);
