import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { constantEqual, hashToken, randomToken } from './security.ts';

export const transferPattern = /^TRF1:[A-Za-z0-9_-]{43}$/;
export const TRANSFER_TOKEN_TTL_MS = 5 * 60 * 1000;
export const MAX_TRANSFER_PAISE = 100_000; // ₹1,000 per transfer
export const MIN_TRANSFER_PAISE = 100; // ₹1 minimum

export function newTransferCode(): string {
  return 'TRF1:' + randomToken();
}

export function encryptTransferCode(code: string, id: string, key: Buffer): string {
  if (key.length !== 32 || !transferPattern.test(code)) {
    throw new Error('Invalid transfer token encryption input');
  }
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from('atlas:transfer:v1:' + id));
  const encrypted = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}

export function decryptTransferCode(
  encoded: string,
  id: string,
  key: Buffer,
  expectedHash: string,
): string {
  const data = Buffer.from(encoded, 'base64url');
  if (key.length !== 32 || data.length !== 76) {
    throw new Error('Invalid encrypted transfer token');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAAD(Buffer.from('atlas:transfer:v1:' + id));
  decipher.setAuthTag(data.subarray(12, 28));
  const code = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  if (!transferPattern.test(code) || !constantEqual(hashToken(code), expectedHash)) {
    throw new Error('Invalid transfer token integrity');
  }
  return code;
}
