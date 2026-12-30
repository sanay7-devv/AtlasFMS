-- Vendor outlet profile fields and menu items table.
-- Non-breaking: existing queries selecting (id, fest_id, name) continue to work unchanged.

ALTER TABLE vendors
  ADD COLUMN IF NOT EXISTS stall_number text,
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Snacks & tea',
  ADD COLUMN IF NOT EXISTS zone text,
  ADD COLUMN IF NOT EXISTS nearest_gate text,
  ADD COLUMN IF NOT EXISTS contact_phone text,
  ADD COLUMN IF NOT EXISTS open_time text,
  ADD COLUMN IF NOT EXISTS close_time text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_category_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_category_check
  CHECK (category IN ('Snacks & tea', 'Street food', 'Desserts', 'Cold drinks', 'Merchandise', 'Other'));

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_zone_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_zone_check
  CHECK (zone IS NULL OR length(zone) <= 80);

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_nearest_gate_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_nearest_gate_check
  CHECK (nearest_gate IS NULL OR nearest_gate IN ('Gate 1', 'Gate 2', 'Gate 3', 'Main Gate'));

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_contact_phone_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_contact_phone_check
  CHECK (contact_phone IS NULL OR contact_phone ~ '^[0-9]{10}$');

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_open_time_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_open_time_check
  CHECK (open_time IS NULL OR open_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_close_time_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_close_time_check
  CHECK (close_time IS NULL OR close_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

ALTER TABLE vendors DROP CONSTRAINT IF EXISTS vendors_description_check;
ALTER TABLE vendors ADD CONSTRAINT vendors_description_check
  CHECK (description IS NULL OR length(description) <= 220);

CREATE TABLE IF NOT EXISTS vendor_items (
  id uuid PRIMARY KEY,
  fest_id uuid NOT NULL,
  vendor_id uuid NOT NULL,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  description text CHECK (description IS NULL OR length(description) <= 160),
  price_paise integer NOT NULL CHECK (price_paise BETWEEN 100 AND 1000000),
  category text NOT NULL CHECK (category IN ('hot-drinks', 'cold-drinks', 'snacks', 'meals', 'sweets', 'merch', 'other')),
  available boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (fest_id, vendor_id) REFERENCES vendors(fest_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS vendor_items_vendor_idx
  ON vendor_items (fest_id, vendor_id, category, sort_order, created_at);

-- Populate safe defaults for existing demo stalls without overwriting customized values.
UPDATE vendors
SET stall_number = 'S-01',
    category = 'Snacks & tea',
    zone = 'Chai Chowk · central lawn, row A',
    nearest_gate = 'Main Gate',
    open_time = '09:00',
    close_time = '22:00',
    description = 'Fresh kulhad chai, iced drinks and quick bites between stage sets.'
WHERE id = '00000000-0000-4000-8000-000000000021'
  AND stall_number IS NULL;

UPDATE vendors
SET stall_number = 'S-02',
    category = 'Street food',
    zone = 'Food Plaza · south walkway, row B',
    nearest_gate = 'Gate 2',
    open_time = '10:00',
    close_time = '22:30',
    description = 'Late-evening snacks, loaded fries and campus favorites.'
WHERE id = '00000000-0000-4000-8000-000000000022'
  AND stall_number IS NULL;
