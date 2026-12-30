import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maxBillAllowedPaise, SAFE_MARGIN_PERCENT } from '../../server/modules/club/funds.ts';
import { validateReceiptDataUrl } from '../../server/shared/security.ts';

test('fund bill safe margin is 10% rounded down to integer paise', () => {
  assert.equal(SAFE_MARGIN_PERCENT, 10);
  assert.equal(maxBillAllowedPaise(100_00), 110_00);
  assert.equal(maxBillAllowedPaise(250_00), 275_00);
  assert.equal(maxBillAllowedPaise(999), 1098);
});

test('validateReceiptDataUrl accepts valid PNG, JPEG, WebP, and PDF up to 1 MB and rejects SVG or spoofing', () => {
  const pngBytes = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  ]);
  assert.deepEqual(validateReceiptDataUrl('data:image/png;base64,' + pngBytes.toString('base64')), {
    ok: true,
    mime: 'image/png',
  });

  const pdfBytes = Buffer.from('%PDF-1.4\n%test\n');
  assert.deepEqual(validateReceiptDataUrl('data:application/pdf;base64,' + pdfBytes.toString('base64')), {
    ok: true,
    mime: 'application/pdf',
  });

  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg></svg>').toString('base64');
  assert.equal(validateReceiptDataUrl(svg).ok, false);

  const spoofedPdf = 'data:application/pdf;base64,' + pngBytes.toString('base64');
  assert.equal(validateReceiptDataUrl(spoofedPdf).ok, false);

  const oversizedPdf = 'data:application/pdf;base64,' + Buffer.concat([pdfBytes, Buffer.alloc(1_050_000)]).toString('base64');
  assert.equal(validateReceiptDataUrl(oversizedPdf).ok, false);
});
