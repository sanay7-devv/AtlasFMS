import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  decryptTransferCode,
  encryptTransferCode,
  MAX_TRANSFER_PAISE,
  MIN_TRANSFER_PAISE,
  newTransferCode,
  transferPattern,
} from '../../server/shared/transfer-code.ts';
import { couponPattern } from '../../server/shared/coupon-code.ts';
import { hashToken } from '../../server/shared/security.ts';

test('transfer token uses distinct TRF1 namespace and enforces AES-GCM identity binding', () => {
  const key = randomBytes(32);
  const wrongKey = randomBytes(32);
  const id = randomUUID();
  const otherId = randomUUID();
  const code = newTransferCode();

  assert.match(code, transferPattern);
  assert.doesNotMatch(code, couponPattern);
  assert.equal(MIN_TRANSFER_PAISE, 100);
  assert.equal(MAX_TRANSFER_PAISE, 100_000);

  const hash = hashToken(code);
  const encrypted = encryptTransferCode(code, id, key);
  assert.equal(decryptTransferCode(encrypted, id, key, hash), code);

  // Wrong id, wrong key, or wrong hash must throw.
  assert.throws(() => decryptTransferCode(encrypted, otherId, key, hash));
  assert.throws(() => decryptTransferCode(encrypted, id, wrongKey, hash));
  assert.throws(() => decryptTransferCode(encrypted, id, key, hashToken(newTransferCode())));
});
