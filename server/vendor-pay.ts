import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from './db.ts';
import { ApiError, forbidden, parse, principal } from './http.ts';
import { hashToken, type Role } from './security.ts';
import {
  decryptVendorPayCode,
  encryptVendorPayCode,
  newVendorPayCode,
  ORDER_QR_TTL_MS,
  vendorPayPattern,
} from './vendor-pay-code.ts';

const uuid = z.string().uuid();
const amountSchema = z.number().int().min(100).max(1_000_000);
const codeSchema = z.string().trim().regex(vendorPayPattern, 'Invalid vendor payment QR code.');
const orderInput = z.object({
  amountPaise: amountSchema,
  note: z.string().trim().max(120).optional(),
}).strict();
const verifyInput = z.object({ code: codeSchema }).strict();
const confirmInput = z.object({
  requestId: uuid,
  code: codeSchema,
  amountPaise: amountSchema.optional(),
}).strict();

type QrRow = {
  id: string;
  fest_id: string;
  vendor_id: string;
  vendor_name: string;
  mode: 'static' | 'order';
  amount_paise: number | null;
  note: string | null;
  expires_at: Date | null;
  paid_at: Date | null;
  expired: boolean;
};

export function vendorPayRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
  key: Buffer | null,
) {
  const router = Router();
  const ready: RequestHandler = (_req, _res, next) =>
    key ? next() : next(new ApiError(503, 'WALLET_DISABLED', 'Demo wallet key is not configured.'));

  // Vendor: fetch or lazily create the stall's permanent static VND1 payment QR.
  router.post('/vendor/payment-qr/static', authenticate, allow('vendor'), ready, async (req, res) => {
    parse(z.object({}).strict(), req.body);
    const u = principal(res);
    if (!u.vendorId) throw forbidden();

    const result = await transaction(pool, async db => {
      const existing = (
        await db.query<{ id: string; token_hash: string; token_encrypted: string }>(
          `SELECT id, token_hash, token_encrypted
           FROM vendor_payment_qrs
           WHERE fest_id = $1 AND vendor_id = $2 AND mode = 'static'
           LIMIT 1`,
          [u.festId, u.vendorId],
        )
      ).rows[0];
      const vendor = (
        await db.query<{ name: string }>('SELECT name FROM vendors WHERE fest_id = $1 AND id = $2', [u.festId, u.vendorId])
      ).rows[0];
      if (!vendor) throw new ApiError(404, 'NOT_FOUND', 'Vendor not found.');

      if (existing) {
        return {
          qrId: existing.id,
          code: decryptVendorPayCode(existing.token_encrypted, existing.id, key!, existing.token_hash),
          mode: 'static' as const,
          vendorName: vendor.name,
        };
      }

      const id = randomUUID();
      const code = newVendorPayCode();
      const hash = hashToken(code);
      const encrypted = encryptVendorPayCode(code, id, key!);
      await db.query(
        `INSERT INTO vendor_payment_qrs (id, fest_id, vendor_id, mode, token_hash, token_encrypted, created_by)
         VALUES ($1, $2, $3, 'static', $4, $5, $6)`,
        [id, u.festId, u.vendorId, hash, encrypted, u.id],
      );
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'vendor_static_qr_created', 'vendor_payment_qr', $3)`,
        [u.festId, u.id, id],
      );
      return { qrId: id, code, mode: 'static' as const, vendorName: vendor.name };
    });

    res.json(result);
  });

  // Vendor: generate a dynamic single-use order QR with locked amount and 5-minute expiry.
  router.post('/vendor/payment-qr/order', authenticate, allow('vendor'), ready, async (req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();
    const input = parse(orderInput, req.body);

    const fest = (
      await pool.query<{ active: boolean; closed_at: Date | null }>(
        'SELECT clock_timestamp() >= starts_at AND clock_timestamp() < ends_at AND closed_at IS NULL AS active, closed_at FROM fests WHERE id = $1',
        [u.festId],
      )
    ).rows[0];
    if (!fest?.active) {
      throw new ApiError(409, 'FEST_CLOSED', fest?.closed_at
        ? 'The fest window has been closed by the administrator.'
        : 'Payments are available during the configured demo fest.');
    }

    const vendor = (
      await pool.query<{ name: string }>('SELECT name FROM vendors WHERE fest_id = $1 AND id = $2', [u.festId, u.vendorId])
    ).rows[0];
    if (!vendor) throw new ApiError(404, 'NOT_FOUND', 'Vendor not found.');

    const id = randomUUID();
    const code = newVendorPayCode();
    const hash = hashToken(code);
    const encrypted = encryptVendorPayCode(code, id, key!);
    const expiresAt = new Date(Date.now() + ORDER_QR_TTL_MS);
    const note = input.note && input.note.length > 0 ? input.note : null;

    await transaction(pool, async db => {
      await db.query(
        `INSERT INTO vendor_payment_qrs
           (id, fest_id, vendor_id, mode, amount_paise, note, token_hash, token_encrypted, expires_at, created_by)
         VALUES ($1, $2, $3, 'order', $4, $5, $6, $7, $8, $9)`,
        [id, u.festId, u.vendorId, input.amountPaise, note, hash, encrypted, expiresAt, u.id],
      );
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'vendor_order_qr_created', 'vendor_payment_qr', $3)`,
        [u.festId, u.id, id],
      );
    });

    res.status(201).json({
      qrId: id,
      code,
      mode: 'order' as const,
      vendorName: vendor.name,
      amountPaise: input.amountPaise,
      note,
      expiresAt: expiresAt.toISOString(),
    });
  });

  // Vendor Soundbox poll: returns payments confirmed strictly after `since` (server clock returned to avoid skew).
  router.get('/vendor/soundbox/latest', authenticate, allow('vendor'), async (req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();
    const rawSince = typeof req.query.since === 'string' ? req.query.since : null;
    const sinceDate = rawSince && !Number.isNaN(Date.parse(rawSince)) ? new Date(rawSince) : null;

    const serverTime = (await pool.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0]!.now;
    if (!sinceDate) {
      res.json({ payments: [], serverTime: serverTime.toISOString() });
      return;
    }

    const rows = (
      await pool.query<{
        id: string;
        amount_paise: number;
        note: string | null;
        payer_name: string;
        paid_at: Date;
      }>(
        `SELECT p.id, p.amount_paise, p.note, u2.display_name AS payer_name, p.paid_at
         FROM vendor_payments p
         JOIN users u2 ON u2.id = p.payer_id
         WHERE p.fest_id = $1 AND p.vendor_id = $2 AND p.paid_at > $3
         ORDER BY p.paid_at ASC, p.id ASC
         LIMIT 20`,
        [u.festId, u.vendorId, sinceDate],
      )
    ).rows;

    res.json({
      payments: rows.map(r => ({
        id: r.id,
        amountPaise: r.amount_paise,
        note: r.note,
        payerName: r.payer_name,
        paidAt: r.paid_at.toISOString(),
      })),
      serverTime: serverTime.toISOString(),
    });
  });

  // Vendor: complete payment history & live totals (includes legacy coupon redemptions count/total).
  router.get('/vendor/payments', authenticate, allow('vendor'), async (_req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();

    const data = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const live = (
        await db.query<{ total: string; count: number }>(
          `SELECT coalesce(sum(amount_paise), 0)::text AS total, count(*)::int AS count
           FROM vendor_payments WHERE fest_id = $1 AND vendor_id = $2`,
          [u.festId, u.vendorId],
        )
      ).rows[0]!;
      const legacy = (
        await db.query<{ total: string; count: number }>(
          `SELECT coalesce(sum(amount_paise), 0)::text AS total, count(*)::int AS count
           FROM coupon_redemptions WHERE fest_id = $1 AND vendor_id = $2`,
          [u.festId, u.vendorId],
        )
      ).rows[0]!;
      const items = (
        await db.query<{
          id: string;
          amount_paise: number;
          note: string | null;
          payer_name: string;
          paid_at: Date;
        }>(
          `SELECT p.id, p.amount_paise, p.note, u2.display_name AS payer_name, p.paid_at
           FROM vendor_payments p
           JOIN users u2 ON u2.id = p.payer_id
           WHERE p.fest_id = $1 AND p.vendor_id = $2
           ORDER BY p.paid_at DESC, p.id DESC
           LIMIT 100`,
          [u.festId, u.vendorId],
        )
      ).rows;
      return {
        totalPaise: (BigInt(live.total) + BigInt(legacy.total)).toString(),
        count: live.count + legacy.count,
        legacyTotalPaise: legacy.total,
        legacyCount: legacy.count,
        items: items.map(r => ({
          id: r.id,
          amountPaise: r.amount_paise,
          note: r.note,
          payerName: r.payer_name,
          paidAt: r.paid_at.toISOString(),
        })),
      };
    });

    res.json(data);
  });

  // Student / Outsider: read-only preview of a scanned vendor VND1 QR.
  router.post('/wallet/pay/verify', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const u = principal(res);
    const { code } = parse(verifyInput, req.body);

    const fest = (
      await pool.query<{ active: boolean; closed_at: Date | null }>(
        'SELECT clock_timestamp() >= starts_at AND clock_timestamp() < ends_at AND closed_at IS NULL AS active, closed_at FROM fests WHERE id = $1',
        [u.festId],
      )
    ).rows[0];
    if (!fest?.active) {
      throw new ApiError(409, 'FEST_CLOSED', fest?.closed_at
        ? 'The fest window has been closed by the administrator.'
        : 'Payments are available during the configured demo fest.');
    }

    const row = (
      await pool.query<QrRow>(
        `SELECT q.id, q.fest_id, q.vendor_id, v.name AS vendor_name, q.mode,
                q.amount_paise, q.note, q.expires_at, q.paid_at,
                (q.expires_at IS NOT NULL AND q.expires_at <= clock_timestamp()) AS expired
         FROM vendor_payment_qrs q
         JOIN vendors v ON (v.fest_id, v.id) = (q.fest_id, q.vendor_id)
         WHERE q.fest_id = $1 AND q.token_hash = $2`,
        [u.festId, hashToken(code)],
      )
    ).rows[0];
    if (!row) throw new ApiError(404, 'INVALID_QR', 'Vendor payment QR not found.');
    if (row.mode === 'order' && row.paid_at) {
      throw new ApiError(409, 'ALREADY_PAID', 'This order QR has already been paid.');
    }
    if (row.mode === 'order' && row.expired) {
      throw new ApiError(409, 'EXPIRED', 'This order QR has expired. Ask the vendor for a new one.');
    }

    res.json({
      vendorName: row.vendor_name,
      mode: row.mode,
      lockedAmountPaise: row.amount_paise,
      note: row.note,
      expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
    });
  });

  // Student / Outsider: atomic wallet payment against a scanned vendor VND1 QR.
  router.post('/wallet/pay/confirm', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const u = principal(res);
    const input = parse(confirmInput, req.body);

    const output = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');

      // Check idempotency key first.
      const existing = (
        await db.query<{ id: string; amount_paise: number; vendor_name: string }>(
          `SELECT p.id, p.amount_paise, v.name AS vendor_name
           FROM vendor_payments p
           JOIN vendors v ON (v.fest_id, v.id) = (p.fest_id, p.vendor_id)
           WHERE p.fest_id = $1 AND p.payer_id = $2 AND p.request_id = $3`,
          [u.festId, u.id, input.requestId],
        )
      ).rows[0];
      if (existing) {
        const balance = (
          await db.query<{ balance_paise: number }>(
            'SELECT balance_paise FROM wallets WHERE fest_id = $1 AND user_id = $2',
            [u.festId, u.id],
          )
        ).rows[0]?.balance_paise ?? 0;
        return {
          paymentId: existing.id,
          vendorName: existing.vendor_name,
          amountPaise: existing.amount_paise,
          balancePaise: balance,
          replayed: true,
        };
      }

      const fest = (
        await db.query<{ active: boolean; closed_at: Date | null }>(
          'SELECT clock_timestamp() >= starts_at AND clock_timestamp() < ends_at AND closed_at IS NULL AS active, closed_at FROM fests WHERE id = $1',
          [u.festId],
        )
      ).rows[0];
      if (!fest?.active) {
        throw new ApiError(409, 'FEST_CLOSED', fest?.closed_at
          ? 'The fest window has been closed by the administrator.'
          : 'Payments are available during the configured demo fest.');
      }

      // Lock the QR row to serialize single-use order payments and recheck expiry after wait.
      const qr = (
        await db.query<QrRow>(
          `SELECT q.id, q.fest_id, q.vendor_id, v.name AS vendor_name, q.mode,
                  q.amount_paise, q.note, q.expires_at, q.paid_at,
                  (q.expires_at IS NOT NULL AND q.expires_at <= clock_timestamp()) AS expired
           FROM vendor_payment_qrs q
           JOIN vendors v ON (v.fest_id, v.id) = (q.fest_id, q.vendor_id)
           WHERE q.fest_id = $1 AND q.token_hash = $2
           FOR UPDATE OF q`,
          [u.festId, hashToken(input.code)],
        )
      ).rows[0];
      if (!qr) throw new ApiError(404, 'INVALID_QR', 'Vendor payment QR not found.');
      if (qr.mode === 'order' && qr.paid_at) {
        throw new ApiError(409, 'ALREADY_PAID', 'This order QR has already been paid.');
      }
      if (qr.mode === 'order' && qr.expired) {
        throw new ApiError(409, 'EXPIRED', 'This order QR has expired. Ask the vendor for a new one.');
      }

      // Server always enforces the locked order amount; static QR requires a valid client amount.
      const chargePaise = qr.mode === 'order' ? qr.amount_paise! : input.amountPaise;
      if (!chargePaise || chargePaise < 100 || chargePaise > 1_000_000) {
        throw new ApiError(400, 'INVALID_AMOUNT', 'Enter a payment amount between ₹1 and ₹10,000.');
      }

      await db.query('INSERT INTO wallets (fest_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.festId, u.id]);
      const balance = (
        await db.query<{ balance_paise: number }>(
          'SELECT balance_paise FROM wallets WHERE fest_id = $1 AND user_id = $2 FOR UPDATE',
          [u.festId, u.id],
        )
      ).rows[0]!.balance_paise;
      if (balance < chargePaise) {
        throw new ApiError(409, 'INSUFFICIENT_FUNDS', 'Not enough mock wallet balance. Top up your wallet first.');
      }

      const nextBalance = balance - chargePaise;
      const paymentId = randomUUID();
      await db.query('UPDATE wallets SET balance_paise = $3 WHERE fest_id = $1 AND user_id = $2', [u.festId, u.id, nextBalance]);
      await db.query(
        `INSERT INTO vendor_payments (id, fest_id, vendor_id, payer_id, qr_id, amount_paise, request_id, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [paymentId, u.festId, qr.vendor_id, u.id, qr.id, chargePaise, input.requestId, qr.note],
      );
      await db.query(
        `INSERT INTO wallet_entries (id, fest_id, user_id, request_id, kind, amount_paise, balance_after_paise)
         VALUES ($1, $2, $3, $4, 'vendor_payment', $5, $6)`,
        [randomUUID(), u.festId, u.id, input.requestId, chargePaise, nextBalance],
      );
      if (qr.mode === 'order') {
        await db.query('UPDATE vendor_payment_qrs SET paid_at = clock_timestamp() WHERE id = $1', [qr.id]);
      }
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'vendor_payment_completed', 'vendor_payment', $3)`,
        [u.festId, u.id, paymentId],
      );

      return {
        paymentId,
        vendorName: qr.vendor_name,
        amountPaise: chargePaise,
        balancePaise: nextBalance,
        replayed: false,
      };
    });

    res.status(output.replayed ? 200 : 201).json(output);
  });

  return router;
}
