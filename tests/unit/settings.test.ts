import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  passwordPolicyError,
  passwordRuleChecks,
  summarizeDevice,
  validateAvatarDataUrl,
} from '../../server/shared/security.ts';

test('password policy requires 12+ chars, uppercase, lowercase, number, and special character', () => {
  assert.equal(passwordPolicyError('PearlDemo!2026'), null);
  assert.equal(passwordPolicyError('StrongPass#99'), null);

  assert.match(passwordPolicyError('Short!1aA') ?? '', /12 characters/);
  assert.match(passwordPolicyError('alllowercase!123') ?? '', /uppercase/);
  assert.match(passwordPolicyError('ALLUPPERCASE!123') ?? '', /lowercase/);
  assert.match(passwordPolicyError('NoNumbersHere!!') ?? '', /number/);
  assert.match(passwordPolicyError('NoSpecialChar123') ?? '', /special character/);
  assert.match(passwordPolicyError('A1a!' + 'x'.repeat(130)) ?? '', /128 characters/);

  const checks = passwordRuleChecks('Ab1!');
  assert.deepEqual(checks, {
    minLength: false,
    maxLength: true,
    uppercase: true,
    lowercase: true,
    number: true,
    special: true,
  });
});

test('summarizeDevice produces concise browser/OS labels without leaking raw user-agent strings', () => {
  assert.equal(
    summarizeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'),
    'Chrome on Windows',
  );
  assert.equal(
    summarizeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'),
    'Safari on iOS',
  );
  assert.equal(
    summarizeDevice('Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'),
    'Firefox on Linux',
  );
  assert.equal(
    summarizeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Edg/131.0.0.0'),
    'Edge on Windows',
  );
  assert.equal(summarizeDevice(undefined), 'Unknown device');
});

test('validateAvatarDataUrl accepts valid PNG/JPEG/WebP magic bytes and rejects SVG, spoofing, or oversized data', () => {
  const pngBytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  const validPng = 'data:image/png;base64,' + pngBytes.toString('base64');
  assert.deepEqual(validateAvatarDataUrl(validPng), { ok: true, mime: 'image/png' });

  const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const validJpeg = 'data:image/jpeg;base64,' + jpegBytes.toString('base64');
  assert.deepEqual(validateAvatarDataUrl(validJpeg), { ok: true, mime: 'image/jpeg' });

  const webpBytes = Buffer.from('RIFF\x24\x00\x00\x00WEBP\x56\x50\x38\x20', 'binary');
  const validWebp = 'data:image/webp;base64,' + webpBytes.toString('base64');
  assert.deepEqual(validateAvatarDataUrl(validWebp), { ok: true, mime: 'image/webp' });

  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64');
  assert.equal(validateAvatarDataUrl(svg).ok, false);

  const spoofedJpeg = 'data:image/jpeg;base64,' + pngBytes.toString('base64');
  assert.equal(validateAvatarDataUrl(spoofedJpeg).ok, false);

  const oversized = 'data:image/png;base64,' + Buffer.concat([pngBytes, Buffer.alloc(160_000)]).toString('base64');
  assert.equal(validateAvatarDataUrl(oversized).ok, false);
});
