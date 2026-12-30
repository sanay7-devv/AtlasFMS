import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  decryptVendorPayCode,
  encryptVendorPayCode,
  newVendorPayCode,
  vendorPayPattern,
} from '../../server/shared/vendor-pay-code.ts';
import { couponPattern } from '../../server/shared/coupon-code.ts';
import { transferPattern } from '../../server/shared/transfer-code.ts';
import { hashToken } from '../../server/shared/security.ts';
import { vendorPayConfirmInput, verificationCodeFromId } from '../../server/modules/vendor/vendor-pay.ts';
import { newVendorPayCode as newCode } from '../../server/shared/vendor-pay-code.ts';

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

test('vendor payment itemized confirm input and verification code formatting', () => {
  const paymentId = 'a7k21234-5678-4000-8000-000000000001';
  assert.equal(verificationCodeFromId(paymentId), 'A7K2');

  const parsed = vendorPayConfirmInput.parse({
    requestId: randomUUID(),
    code: newCode(),
    items: [{ itemId: randomUUID(), quantity: 2, expectedUnitPricePaise: 3000 }],
    note: '  less sugar  ',
  });
  assert.equal(parsed.note, 'less sugar');
  assert.equal(parsed.items?.length, 1);

  assert.equal(
    vendorPayConfirmInput.safeParse({
      requestId: randomUUID(),
      code: newCode(),
      items: [{ itemId: randomUUID(), quantity: 0 }],
    }).success,
    false,
  );
  assert.equal(
    vendorPayConfirmInput.safeParse({
      requestId: randomUUID(),
      code: newCode(),
      items: [{ itemId: randomUUID(), quantity: 51 }],
    }).success,
    false,
  );
  assert.equal(
    vendorPayConfirmInput.safeParse({
      requestId: randomUUID(),
      code: newCode(),
      note: 'x'.repeat(121),
    }).success,
    false,
  );
});
