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

export const BITS_GOOGLE_DOMAIN = 'hyderabad.bits-pilani.ac.in';

export function normalizeGoogleEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidGoogleEmail(email: string): boolean {
  const normalized = normalizeGoogleEmail(email);
  return (
    normalized.length >= 5 &&
    normalized.length <= 254 &&
    /^[a-z0-9][a-z0-9._+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(normalized)
  );
}

export function hashGoogleEmail(raw: string): string {
  return createHash('sha256').update(normalizeGoogleEmail(raw)).digest('hex');
}

export function maskGoogleEmail(raw: string): string {
  const normalized = normalizeGoogleEmail(raw);
  const at = normalized.indexOf('@');
  if (at <= 0 || at === normalized.length - 1) return '***';
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  const prefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${prefix}***@${domain}`.slice(0, 120);
}

export function deriveDisplayNameFromGoogle(name?: string | null, email?: string | null): string {
  const trimmed = (name ?? '').replace(/\s+/g, ' ').trim();
  if (trimmed.length >= 1) return trimmed.slice(0, 80);
  const local = normalizeGoogleEmail(email ?? '').split('@')[0] ?? '';
  const cleaned = local
    .replace(/[._+-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Student';
  const titled = cleaned
    .split(' ')
    .map(part => (part ? part[0]!.toUpperCase() + part.slice(1) : ''))
    .join(' ')
    .trim();
  return (titled || 'Student').slice(0, 80);
}

export function syntheticEmailForGoogle(sub: string, email?: string | null): string {
  const digest = createHash('sha256').update('google:' + sub).digest('hex').slice(0, 10);
  const rawLocal = normalizeGoogleEmail(email ?? '').split('@')[0] ?? 'student';
  const safeLocal = rawLocal
    .replace(/[^a-z0-9._+-]+/g, '.')
    .replace(/^[._+-]+/, '')
    .replace(/[._+-]+$/, '')
    .slice(0, 50) || 'student';
  return `${safeLocal}.${digest}@example.test`;
}

export function isVerifiedBitsHyderabadEmail(
  email: string | undefined,
  hd: string | undefined,
  emailVerified: boolean | undefined,
): boolean {
  if (emailVerified !== true || !email) return false;
  const normalized = normalizeGoogleEmail(email);
  return (
    normalized.endsWith('@' + BITS_GOOGLE_DOMAIN) &&
    normalizeGoogleEmail(hd ?? '') === BITS_GOOGLE_DOMAIN
  );
}

export function passwordRuleChecks(password: string) {
  return {
    minLength: password.length >= 12,
    maxLength: password.length <= 128,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[^A-Za-z0-9\s]/.test(password),
  };
}

export function passwordPolicyError(password: string): string | null {
  const c = passwordRuleChecks(password);
  if (!c.maxLength) return 'Password must be 128 characters or fewer.';
  const missing: string[] = [];
  if (!c.minLength) missing.push('at least 12 characters');
  if (!c.uppercase) missing.push('one uppercase letter');
  if (!c.lowercase) missing.push('one lowercase letter');
  if (!c.number) missing.push('one number');
  if (!c.special) missing.push('one special character');
  return missing.length ? `Password must include ${missing.join(', ')}.` : null;
}

export function summarizeDevice(userAgent: string | undefined): string {
  const ua = (userAgent ?? '').slice(0, 512);
  if (!ua) return 'Unknown device';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/curl\//i.test(ua)) browser = 'curl';
  else if (/node|undici/i.test(ua)) browser = 'API client';

  let os = '';
  if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  const label = os ? `${browser} on ${os}` : browser;
  return label.slice(0, 80);
}

const MAX_AVATAR_BYTES = 150 * 1024;
const AVATAR_PATTERN = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export function validateAvatarDataUrl(
  value: string,
): { ok: true; mime: 'image/png' | 'image/jpeg' | 'image/webp' } | { ok: false; message: string } {
  if (value.length > 220_000) {
    return { ok: false, message: 'Profile picture is too large. Choose an image under 150 KB.' };
  }
  const match = AVATAR_PATTERN.exec(value);
  if (!match) {
    return { ok: false, message: 'Profile picture must be a PNG, JPEG, or WebP image.' };
  }
  const mime = match[1] as 'image/png' | 'image/jpeg' | 'image/webp';
  const base64 = match[2]!;
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length < 12 || buffer.length > MAX_AVATAR_BYTES) {
    return { ok: false, message: 'Profile picture must be a valid image under 150 KB.' };
  }
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  const valid = (mime === 'image/png' && isPng) || (mime === 'image/jpeg' && isJpeg) || (mime === 'image/webp' && isWebp);
  if (!valid) {
    return { ok: false, message: 'Image content does not match its declared PNG, JPEG, or WebP format.' };
  }
  return { ok: true, mime };
}

const MAX_RECEIPT_BYTES = 1024 * 1024;
const RECEIPT_PATTERN = /^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/;

export function validateReceiptDataUrl(
  value: string,
): { ok: true; mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf' } | { ok: false; message: string } {
  if (value.length > 1_450_000) {
    return { ok: false, message: 'Receipt file is too large. Keep uploads under 1 MB.' };
  }
  const match = RECEIPT_PATTERN.exec(value);
  if (!match) {
    return { ok: false, message: 'Receipt must be a PNG, JPEG, WebP image, or PDF document.' };
  }
  const mime = match[1] as 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  const buffer = Buffer.from(match[2]!, 'base64');
  if (buffer.length < 8 || buffer.length > MAX_RECEIPT_BYTES) {
    return { ok: false, message: 'Receipt must be a valid file under 1 MB.' };
  }
  const isPng =
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';

  const valid =
    (mime === 'image/png' && isPng) ||
    (mime === 'image/jpeg' && isJpeg) ||
    (mime === 'image/webp' && isWebp) ||
    (mime === 'application/pdf' && isPdf);
  if (!valid) {
    return { ok: false, message: 'File content does not match its declared PNG, JPEG, WebP, or PDF format.' };
  }
  return { ok: true, mime };
}
