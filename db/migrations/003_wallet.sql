CREATE TABLE wallets (
  fest_id uuid NOT NULL REFERENCES fests(id),
  user_id uuid NOT NULL REFERENCES users(id),
  balance_paise integer NOT NULL DEFAULT 0 CHECK (balance_paise BETWEEN 0 AND 10000000),
  PRIMARY KEY (fest_id,user_id)
);
CREATE TABLE coupons (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL,
  user_id uuid NOT NULL,
  vendor_id uuid NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 1000000),
  token_hash char(64) UNIQUE NOT NULL,
  token_encrypted text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (fest_id,user_id) REFERENCES wallets(fest_id,user_id),
  FOREIGN KEY (fest_id,vendor_id) REFERENCES vendors(fest_id,id),
  UNIQUE (fest_id,user_id,id),
  UNIQUE (fest_id,vendor_id,id,amount_paise),
  CHECK (expires_at > created_at)
);
CREATE TABLE wallet_entries (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL,
  user_id uuid NOT NULL,
  request_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('topup','coupon_issued')),
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 1000000),
  balance_after_paise integer NOT NULL CHECK (balance_after_paise BETWEEN 0 AND 10000000),
  coupon_id uuid UNIQUE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (fest_id,user_id) REFERENCES wallets(fest_id,user_id),
  FOREIGN KEY (fest_id,user_id,coupon_id) REFERENCES coupons(fest_id,user_id,id),
  UNIQUE (fest_id,user_id,request_id),
  CHECK ((kind='coupon_issued') = (coupon_id IS NOT NULL))
);
CREATE TABLE coupon_redemptions (
  coupon_id uuid PRIMARY KEY,
  fest_id uuid NOT NULL,
  vendor_id uuid NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise BETWEEN 100 AND 1000000),
  request_id uuid NOT NULL,
  redeemed_by uuid NOT NULL REFERENCES users(id),
  redeemed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (fest_id,vendor_id,coupon_id,amount_paise) REFERENCES coupons(fest_id,vendor_id,id,amount_paise),
  UNIQUE (fest_id,vendor_id,request_id)
);
CREATE INDEX wallet_entries_history ON wallet_entries(fest_id,user_id,created_at DESC);
CREATE INDEX coupons_owner ON coupons(fest_id,user_id,created_at DESC);
CREATE INDEX coupon_redemptions_vendor ON coupon_redemptions(fest_id,vendor_id,redeemed_at DESC);

