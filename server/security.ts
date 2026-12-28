import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const randomToken = () => randomBytes(32).toString('base64url');
export const validToken = (token: unknown): token is string => typeof token === 'string' && TOKEN.test(token);
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export function constantEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, COST, (error, key) => error ? reject(error) : resolve(key));
  });
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return ['scrypt-v1', salt.toString('hex'), key.toString('hex')].join('$');
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [version, salt, key, ...extra] = stored.split('$');
  if (version !== 'scrypt-v1' || !salt || !key || extra.length ||
      !/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(key)) return false;
  const calculated = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(calculated, Buffer.from(key, 'hex'));
}
export function readCookie(header: string | undefined, name: string): string | undefined {
  const matching = (header ?? '').split(';').map(v => v.trim())
    .filter(v => v.startsWith(name + '=')).map(v => v.slice(name.length + 1));
  return matching.length === 1 ? matching[0] : undefined;
}
export function correctOrigin(origin: string | undefined, allowed: string): boolean {
  return origin === allowed;
}
export type Role = 'attendee' | 'outsider' | 'organiser' | 'vendor' | 'gate' | 'admin';
export type Membership = { role: Role; clubId: string | null; vendorId: string | null };
export function canAccessScope(m: Membership, type: 'club' | 'vendor', id: string): boolean {
  return m.role === 'admin' || (type === 'club' ?
    m.role === 'organiser' && m.clubId === id :
    m.role === 'vendor' && m.vendorId === id);
}
export function isSyntheticEmail(email: string): boolean {
  return /^[a-z0-9][a-z0-9._+-]{0,63}@example\.test$/.test(email);
}
