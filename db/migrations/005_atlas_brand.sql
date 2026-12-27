-- ATLAS rebrand: change only the original synthetic fest's default name.
-- Preserve fest ID, dates, bookings, wallet/pass records and any custom name.
UPDATE fests
SET name = 'ATLAS Demo Fest'
WHERE id = '00000000-0000-4000-8000-000000000001'
  AND name = 'PearlOps Demo Fest';
