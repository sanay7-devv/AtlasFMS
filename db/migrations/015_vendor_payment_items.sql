-- Immutable line-item snapshot for itemized vendor QR payments and expanded note limit.
CREATE TABLE IF NOT EXISTS vendor_payment_items (
  id uuid PRIMARY KEY,
  payment_id uuid NOT NULL REFERENCES vendor_payments(id) ON DELETE CASCADE,
  item_id uuid REFERENCES vendor_items(id) ON DELETE SET NULL,
  item_name text NOT NULL CHECK (length(btrim(item_name)) BETWEEN 1 AND 60),
  unit_price_paise integer NOT NULL CHECK (unit_price_paise BETWEEN 100 AND 1000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  line_total_paise integer NOT NULL CHECK (line_total_paise = unit_price_paise * quantity)
);

CREATE INDEX IF NOT EXISTS vendor_payment_items_payment_idx
  ON vendor_payment_items (payment_id);

ALTER TABLE vendor_payments DROP CONSTRAINT IF EXISTS vendor_payments_note_check;
ALTER TABLE vendor_payments ADD CONSTRAINT vendor_payments_note_check
  CHECK (note IS NULL OR length(note) <= 240);
