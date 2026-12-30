import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateHoursWindow,
  vendorItemCreateSchema,
  vendorItemPatchSchema,
  vendorProfilePatchSchema,
} from '../../server/modules/vendor/vendor-workspace.ts';

describe('vendor workspace validation', () => {
  it('validates vendor profile patches and normalizes empty strings to null', () => {
    const parsed = vendorProfilePatchSchema.parse({
      name: '  Chai Junction  ',
      category: 'Snacks & tea',
      zone: '   ',
      nearestGate: '',
      contactPhone: '',
      openTime: '09:30',
      closeTime: '21:00',
      description: 'Fresh snacks',
    });
    assert.equal(parsed.name, 'Chai Junction');
    assert.equal(parsed.zone, null);
    assert.equal(parsed.nearestGate, null);
    assert.equal(parsed.contactPhone, null);
    assert.equal(parsed.openTime, '09:30');
    assert.equal(parsed.closeTime, '21:00');
  });

  it('rejects invalid vendor profile fields', () => {
    assert.equal(vendorProfilePatchSchema.safeParse({ name: 'A' }).success, false);
    assert.equal(vendorProfilePatchSchema.safeParse({ contactPhone: '12345' }).success, false);
    assert.equal(vendorProfilePatchSchema.safeParse({ openTime: '25:00' }).success, false);
    assert.equal(vendorProfilePatchSchema.safeParse({ category: 'Invalid' }).success, false);
    assert.equal(validateHoursWindow('18:00', '18:15'), 'Closing time must be at least 30 minutes after opening time.');
    assert.equal(validateHoursWindow('09:00', '18:00'), null);
  });

  it('validates menu item create/patch schemas with integer paise', () => {
    const created = vendorItemCreateSchema.parse({
      name: '  Kulhad chai  ',
      pricePaise: 3000,
      category: 'hot-drinks',
      description: '',
    });
    assert.equal(created.name, 'Kulhad chai');
    assert.equal(created.pricePaise, 3000);
    assert.equal(created.description, null);

    assert.equal(vendorItemCreateSchema.safeParse({ name: 'Tea', pricePaise: 50, category: 'hot-drinks' }).success, false);
    assert.equal(vendorItemCreateSchema.safeParse({ name: 'Tea', pricePaise: 1000001, category: 'hot-drinks' }).success, false);
    assert.equal(vendorItemCreateSchema.safeParse({ name: 'Tea', pricePaise: 3000.5, category: 'hot-drinks' }).success, false);
    assert.equal(vendorItemPatchSchema.safeParse({}).success, false);
    assert.equal(vendorItemPatchSchema.safeParse({ available: false }).success, true);
  });
});
