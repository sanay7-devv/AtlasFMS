-- Inter-wallet QR transfer ledger kinds, short-lived single-use TRF1 tokens, and admin-reversible transfers.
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
    'transfer_reversal_in'
  ));

CREATE TABLE IF NOT EXISTS wallet_transfer_tokens (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  receiver_id uuid NOT NULL REFERENCES users(id),
  token_hash char(64) NOT NULL UNIQUE,
  token_encrypted text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  used_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS wallet_transfer_tokens_receiver
  ON wallet_transfer_tokens (fest_id, receiver_id, created_at DESC);

CREATE TABLE IF NOT EXISTS wallet_transfers (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL REFERENCES fests(id),
  token_id uuid NOT NULL UNIQUE REFERENCES wallet_transfer_tokens(id),
  sender_id uuid NOT NULL REFERENCES users(id),
  receiver_id uuid NOT NULL REFERENCES users(id),
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 100000),
  request_id uuid NOT NULL,
  reversed_at timestamptz,
  reversed_by uuid REFERENCES users(id),
  reversal_reason text CHECK (reversal_reason IS NULL OR length(reversal_reason) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (sender_id <> receiver_id),
  UNIQUE (fest_id, sender_id, request_id)
);

CREATE INDEX IF NOT EXISTS wallet_transfers_fest_time
  ON wallet_transfers (fest_id, created_at DESC, id DESC);
