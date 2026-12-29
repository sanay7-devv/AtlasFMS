import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  decryptVendorPayCode,
  encryptVendorPayCode,
  newVendorPayCode,
  vendorPayPattern,
} from '../../server/vendor-pay-code.ts';
import { couponPattern } from '../../server/coupon-code.ts';
import { transferPattern } from '../../server/transfer-code.ts';
import { hashToken } from '../../server/security.ts';

test('vendor payment QR uses distinct VND1 namespace and AES-256-GCM identity binding', () => {
  const key = randomBytes(32);
  const wrongKey = randomBytes(32);
  const id = randomUUID();
  const otherId = randomUUID();
  const code = newVendorPayCode();

  assert.match(code, vendorPayPattern);
  assert.doesNotMatch(code, couponPattern);
  assert.doesNotMatch(code, transferPattern);

  const hash = hashToken(code);
  const encrypted = encryptVendorPayCode(code, id, key);
  assert.equal(decryptVendorPayCode(encrypted, id, key, hash), code);

  assert.throws(() => decryptVendorPayCode(encrypted, otherId, key, hash));
  assert.throws(() => decryptVendorPayCode(encrypted, id, wrongKey, hash));
  assert.throws(() => decryptVendorPayCode(encrypted, id, key, hashToken(newVendorPayCode())));
});
