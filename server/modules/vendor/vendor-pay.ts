import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, forbidden, parse, principal } from '../../shared/http.ts';
import { hashToken, type Role } from '../../shared/security.ts';
import {
  decryptVendorPayCode,
  encryptVendorPayCode,
  newVendorPayCode,
  ORDER_QR_TTL_MS,
  vendorPayPattern,
} from '../../shared/vendor-pay-code.ts';

const uuid = z.string().uuid();
const amountSchema = z.number().int().min(100).max(1_000_000);
const codeSchema = z.string().trim().regex(vendorPayPattern, 'Invalid vendor payment QR code.');
const orderInput = z.object({
  amountPaise: amountSchema,
  note: z.string().trim().max(120).optional(),
}).strict();
const verifyInput = z.object({ code: codeSchema }).strict();
export const selectedItemInput = z.object({
  itemId: uuid,
  quantity: z.number().int().min(1).max(50),
  expectedUnitPricePaise: amountSchema.optional(),
}).strict();
export const vendorPayConfirmInput = z.object({
  requestId: uuid,
  code: codeSchema,
  amountPaise: amountSchema.optional(),
  items: z.array(selectedItemInput).min(1).max(25).optional(),
  note: z.string().trim().max(120).optional(),
}).strict();

export function verificationCodeFromId(paymentId: string): string {
  return paymentId.replace(/-/g, '').slice(0, 4).toUpperCase();
}

export type PaymentLineItem = {
  itemName: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
};

type PaymentItemRow = {
  payment_id: string;
  item_name: string;
  unit_price_paise: number;
  quantity: number;
  line_total_paise: number;
};

async function loadPaymentItemsMap(
  db: pg.Pool | pg.PoolClient,
  paymentIds: string[],
): Promise<Map<string, PaymentLineItem[]>> {
  const map = new Map<string, PaymentLineItem[]>();
  if (paymentIds.length === 0) return map;
  const rows = (
    await db.query<PaymentItemRow>(
      `SELECT payment_id, item_name, unit_price_paise, quantity, line_total_paise
       FROM vendor_payment_items
       WHERE payment_id = ANY($1::uuid[])
       ORDER BY item_name ASC, id ASC`,
      [paymentIds],
    )
  ).rows;
  for (const r of rows) {
    const list = map.get(r.payment_id) ?? [];
    list.push({
      itemName: r.item_name,
      unitPricePaise: r.unit_price_paise,
      quantity: r.quantity,
      lineTotalPaise: r.line_total_paise,
    });
    map.set(r.payment_id, list);
  }
  return map;
}

type QrRow = {
  id: string;
  fest_id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_category: string;
  vendor_zone: string | null;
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

    const itemMap = await loadPaymentItemsMap(pool, rows.map(r => r.id));

    res.json({
      payments: rows.map(r => ({
        id: r.id,
        verificationCode: verificationCodeFromId(r.id),
        amountPaise: r.amount_paise,
        note: r.note,
        payerName: r.payer_name,
        paidAt: r.paid_at.toISOString(),
        items: itemMap.get(r.id) ?? [],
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
      const itemMap = await loadPaymentItemsMap(db, items.map(r => r.id));
      return {
        totalPaise: (BigInt(live.total) + BigInt(legacy.total)).toString(),
        count: live.count + legacy.count,
        legacyTotalPaise: legacy.total,
        legacyCount: legacy.count,
        items: items.map(r => ({
          id: r.id,
          verificationCode: verificationCodeFromId(r.id),
          amountPaise: r.amount_paise,
          note: r.note,
          payerName: r.payer_name,
          paidAt: r.paid_at.toISOString(),
          items: itemMap.get(r.id) ?? [],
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
        `SELECT q.id, q.fest_id, q.vendor_id, v.name AS vendor_name,
                v.category AS vendor_category, v.zone AS vendor_zone, q.mode,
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

    const menuItems =
      row.mode === 'static'
        ? (
            await pool.query<{
              id: string;
              name: string;
              description: string | null;
              price_paise: number;
              category: string;
            }>(
              `SELECT id, name, description, price_paise, category
               FROM vendor_items
               WHERE fest_id = $1 AND vendor_id = $2 AND available = true
               ORDER BY category ASC, sort_order ASC, created_at ASC, id ASC`,
              [u.festId, row.vendor_id],
            )
          ).rows.map(m => ({
            id: m.id,
            name: m.name,
            description: m.description,
            pricePaise: m.price_paise,
            category: m.category,
          }))
        : [];

    res.json({
      vendorName: row.vendor_name,
      vendorCategory: row.vendor_category,
      vendorZone: row.vendor_zone,
      mode: row.mode,
      lockedAmountPaise: row.amount_paise,
      note: row.note,
      expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
      menuItems,
    });
  });

  // Student / Outsider: atomic wallet payment against a scanned vendor VND1 QR.
  router.post('/wallet/pay/confirm', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const u = principal(res);
    const input = parse(vendorPayConfirmInput, req.body);

    const output = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');

      // Check idempotency key first.
      const existing = (
        await db.query<{ id: string; amount_paise: number; note: string | null; vendor_name: string }>(
          `SELECT p.id, p.amount_paise, p.note, v.name AS vendor_name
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
        const savedItems = (await loadPaymentItemsMap(db, [existing.id])).get(existing.id) ?? [];
        return {
          paymentId: existing.id,
          verificationCode: verificationCodeFromId(existing.id),
          vendorName: existing.vendor_name,
          amountPaise: existing.amount_paise,
          note: existing.note,
          items: savedItems,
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
          `SELECT q.id, q.fest_id, q.vendor_id, v.name AS vendor_name,
                  v.category AS vendor_category, v.zone AS vendor_zone, q.mode,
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

      // Resolve line items & exact charge server-side.
      const snapshotItems: { itemId: string; itemName: string; unitPricePaise: number; quantity: number; lineTotalPaise: number }[] = [];
      let chargePaise: number | undefined;
      let storedNote: string | null = qr.note;

      if (qr.mode === 'order') {
        chargePaise = qr.amount_paise!;
      } else {
        const studentNote = input.note && input.note.length > 0 ? input.note : null;
        if (input.items && input.items.length > 0) {
          const seen = new Set<string>();
          for (const sel of input.items) {
            if (seen.has(sel.itemId)) {
              throw new ApiError(400, 'DUPLICATE_ITEM', 'Duplicate menu item in order. Adjust quantity instead.');
            }
            seen.add(sel.itemId);
          }
          const ids = input.items.map(s => s.itemId);
          const dbItems = (
            await db.query<{ id: string; name: string; price_paise: number; available: boolean }>(
              `SELECT id, name, price_paise, available
               FROM vendor_items
               WHERE fest_id = $1 AND vendor_id = $2 AND id = ANY($3::uuid[])
               FOR SHARE`,
              [u.festId, qr.vendor_id, ids],
            )
          ).rows;
          const byId = new Map(dbItems.map(r => [r.id, r]));
          let computed = 0;
          for (const sel of input.items) {
            const found = byId.get(sel.itemId);
            if (!found || !found.available) {
              throw new ApiError(409, 'ITEM_UNAVAILABLE', 'One or more selected items are no longer available. Please review the updated menu.');
            }
            if (sel.expectedUnitPricePaise !== undefined && sel.expectedUnitPricePaise !== found.price_paise) {
              throw new ApiError(409, 'PRICE_CHANGED', `"${found.name}" changed price. Please review the updated menu before paying.`);
            }
            const lineTotal = found.price_paise * sel.quantity;
            computed += lineTotal;
            snapshotItems.push({
              itemId: found.id,
              itemName: found.name,
              unitPricePaise: found.price_paise,
              quantity: sel.quantity,
              lineTotalPaise: lineTotal,
            });
          }
          chargePaise = computed;
        } else {
          chargePaise = input.amountPaise;
        }
        storedNote = studentNote;
      }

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
        [paymentId, u.festId, qr.vendor_id, u.id, qr.id, chargePaise, input.requestId, storedNote],
      );
      for (const line of snapshotItems) {
        await db.query(
          `INSERT INTO vendor_payment_items (id, payment_id, item_id, item_name, unit_price_paise, quantity, line_total_paise)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [randomUUID(), paymentId, line.itemId, line.itemName, line.unitPricePaise, line.quantity, line.lineTotalPaise],
        );
      }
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
        verificationCode: verificationCodeFromId(paymentId),
        vendorName: qr.vendor_name,
        amountPaise: chargePaise,
        note: storedNote,
        items: snapshotItems.map(({ itemName, unitPricePaise, quantity, lineTotalPaise }) => ({
          itemName,
          unitPricePaise,
          quantity,
          lineTotalPaise,
        })),
        balancePaise: nextBalance,
        replayed: false,
      };
    });

    res.status(output.replayed ? 200 : 201).json(output);
  });

  return router;
}
