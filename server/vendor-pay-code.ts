import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { constantEqual, hashToken, randomToken } from './security.ts';

export const vendorPayPattern = /^VND1:[A-Za-z0-9_-]{43}$/;
export const ORDER_QR_TTL_MS = 5 * 60 * 1000;

export function newVendorPayCode(): string {
  return 'VND1:' + randomToken();
}

export function encryptVendorPayCode(code: string, id: string, key: Buffer): string {
  if (key.length !== 32 || !vendorPayPattern.test(code)) {
    throw new Error('Invalid vendor payment QR encryption input');
  }
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from('atlas:vendor-pay:v1:' + id));
  const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function decryptVendorPayCode(
  encoded: string,
  id: string,
  key: Buffer,
  expectedHash: string,
): string {
  const data = Buffer.from(encoded, 'base64url');
  if (key.length !== 32 || data.length !== 76) {
    throw new Error('Invalid encrypted vendor payment QR');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAAD(Buffer.from('atlas:vendor-pay:v1:' + id));
  decipher.setAuthTag(data.subarray(12, 28));
  const code = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  if (!vendorPayPattern.test(code) || !constantEqual(hashToken(code), expectedHash)) {
    throw new Error('Invalid vendor payment QR integrity');
  }
  return code;
}
