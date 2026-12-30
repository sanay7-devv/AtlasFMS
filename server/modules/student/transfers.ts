import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, parse, principal } from '../../shared/http.ts';
import { hashToken, verifyPassword, type Role } from '../../shared/security.ts';
import {
  encryptTransferCode,
  MAX_TRANSFER_PAISE,
  MIN_TRANSFER_PAISE,
  newTransferCode,
  TRANSFER_TOKEN_TTL_MS,
  transferPattern,
} from '../../shared/transfer-code.ts';

const MAX_BALANCE = 10_000_000; // ₹1,00,000 wallet cap
const uuid = z.string().uuid();
const codeSchema = z.string().trim().regex(transferPattern, 'Invalid transfer QR code.');
const verifyInput = z.object({ code: codeSchema }).strict();
const sendInput = z.object({
  requestId: uuid,
  code: codeSchema,
  amountPaise: z.number().int().min(MIN_TRANSFER_PAISE).max(MAX_TRANSFER_PAISE),
  password: z.string().min(12).max(128),
}).strict();
const reverseInput = z.object({
  reason: z.string().trim().min(3).max(200),
}).strict();

const passwordLimiter = rateLimit({
  limit: 20,
  windowMs: 15 * 60_000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT', message: 'Too many transfer attempts. Try again later.' } },
});

type TokenRow = {
  id: string;
  fest_id: string;
  receiver_id: string;
  receiver_name: string;
  expires_at: Date;
  used_at: Date | null;
  expired: boolean;
};

async function lockTwoWallets(db: pg.PoolClient, festId: string, userA: string, userB: string) {
  const ordered = [userA, userB].sort();
  await db.query(
    'INSERT INTO wallets (fest_id, user_id) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING',
    [festId, ordered[0], ordered[1]],
  );
  const rows = (
    await db.query<{ user_id: string; balance_paise: number }>(
      `SELECT user_id, balance_paise
       FROM wallets
       WHERE fest_id = $1 AND user_id IN ($2, $3)
       ORDER BY user_id ASC
       FOR UPDATE`,
      [festId, ordered[0], ordered[1]],
    )
  ).rows;
  const map = new Map(rows.map(r => [r.user_id, r.balance_paise]));
  return {
    get: (id: string) => map.get(id) ?? 0,
  };
}

export function transferRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
  key: Buffer | null,
) {
  const router = Router();
  const ready: RequestHandler = (_req, _res, next) =>
    key ? next() : next(new ApiError(503, 'WALLET_DISABLED', 'Demo wallet key is not configured.'));

  // Receiver generates a short-lived (5 min), single-use TRF1 transfer QR token.
  router.post('/wallet/transfers/receive-qr', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    parse(z.object({}).strict(), req.body);
    const u = principal(res);
    const fest = (
      await pool.query<{ active: boolean; closed_at: Date | null }>(
        'SELECT clock_timestamp() >= starts_at AND clock_timestamp() < ends_at AND closed_at IS NULL AS active, closed_at FROM fests WHERE id = $1',
        [u.festId],
      )
    ).rows[0];
    if (!fest?.active) {
      throw new ApiError(409, 'FEST_CLOSED', fest?.closed_at
        ? 'The fest window has been closed by the administrator.'
        : 'Transfers are available during the configured demo fest.');
    }

    const tokenId = randomUUID();
    const code = newTransferCode();
    const tokenHash = hashToken(code);
    const encrypted = encryptTransferCode(code, tokenId, key!);
    const expiresAt = new Date(Date.now() + TRANSFER_TOKEN_TTL_MS);

    await transaction(pool, async db => {
      await db.query(
        `INSERT INTO wallet_transfer_tokens (id, fest_id, receiver_id, token_hash, token_encrypted, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [tokenId, u.festId, u.id, tokenHash, encrypted, expiresAt],
      );
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'transfer_qr_created', 'wallet_transfer_token', $3)`,
        [u.festId, u.id, tokenId],
      );
    });

    res.status(201).json({
      tokenId,
      code,
      expiresAt: expiresAt.toISOString(),
      maxTransferPaise: MAX_TRANSFER_PAISE,
    });
  });

  // Read-only preview of a receiver's transfer QR before the sender confirms with password.
  router.post('/wallet/transfers/verify', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const u = principal(res);
    const { code } = parse(verifyInput, req.body);
    const row = (
      await pool.query<TokenRow>(
        `SELECT t.id, t.fest_id, t.receiver_id, u2.display_name AS receiver_name,
                t.expires_at, t.used_at, (t.expires_at <= clock_timestamp()) AS expired
         FROM wallet_transfer_tokens t
         JOIN users u2 ON u2.id = t.receiver_id
         WHERE t.fest_id = $1 AND t.token_hash = $2`,
        [u.festId, hashToken(code)],
      )
    ).rows[0];
    if (!row) throw new ApiError(404, 'INVALID_TRANSFER_QR', 'Transfer QR code not found.');
    if (row.used_at) throw new ApiError(409, 'QR_USED', 'This transfer QR code has already been used.');
    if (row.expired) throw new ApiError(409, 'QR_EXPIRED', 'This transfer QR code has expired. Ask the receiver for a new one.');
    if (row.receiver_id === u.id) throw new ApiError(409, 'SELF_TRANSFER', 'You cannot transfer funds to your own wallet.');

    res.json({
      receiverName: row.receiver_name,
      expiresAt: row.expires_at.toISOString(),
      maxTransferPaise: MAX_TRANSFER_PAISE,
    });
  });

  // Execute an atomic, deadlock-free inter-wallet transfer after verifying the sender's password.
  router.post('/wallet/transfers/send', passwordLimiter, authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const u = principal(res);
    const input = parse(sendInput, req.body);

    // Step-up authentication: verify sender password before touching locks or consuming the QR.
    const identity = (
      await pool.query<{ password_hash: string }>(
        `SELECT password_hash FROM identities WHERE user_id = $1 AND provider = 'password'`,
        [u.id],
      )
    ).rows[0];
    if (!identity) {
      throw new ApiError(400, 'NO_PASSWORD_IDENTITY', 'This Google sign-in account has no local password set for transfers.');
    }
    if (!(await verifyPassword(input.password, identity.password_hash))) {
      throw new ApiError(401, 'INVALID_PASSWORD', 'Incorrect password. Transfer was not sent.');
    }

    const result = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');

      // Check idempotency key first.
      const existing = (
        await db.query<{ id: string; amount_paise: number; receiver_id: string; reversed_at: Date | null }>(
          `SELECT id, amount_paise, receiver_id, reversed_at
           FROM wallet_transfers
           WHERE fest_id = $1 AND sender_id = $2 AND request_id = $3`,
          [u.festId, u.id, input.requestId],
        )
      ).rows[0];
      if (existing) {
        if (existing.amount_paise !== input.amountPaise) {
          throw new ApiError(409, 'REQUEST_ID_USED', 'Request identifier already used with different details.');
        }
        const senderBalance = (
          await db.query<{ balance_paise: number }>(
            'SELECT balance_paise FROM wallets WHERE fest_id = $1 AND user_id = $2',
            [u.festId, u.id],
          )
        ).rows[0]?.balance_paise ?? 0;
        return { transferId: existing.id, amountPaise: existing.amount_paise, balancePaise: senderBalance, replayed: true };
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
          : 'Transfers are available during the configured demo fest.');
      }

      const tokenRow = (
        await db.query<TokenRow>(
          `SELECT t.id, t.fest_id, t.receiver_id, u2.display_name AS receiver_name,
                  t.expires_at, t.used_at, (t.expires_at <= clock_timestamp()) AS expired
           FROM wallet_transfer_tokens t
           JOIN users u2 ON u2.id = t.receiver_id
           WHERE t.fest_id = $1 AND t.token_hash = $2
           FOR UPDATE OF t`,
          [u.festId, hashToken(input.code)],
        )
      ).rows[0];
      if (!tokenRow) throw new ApiError(404, 'INVALID_TRANSFER_QR', 'Transfer QR code not found.');
      if (tokenRow.used_at) throw new ApiError(409, 'QR_USED', 'This transfer QR code has already been used.');
      if (tokenRow.expired) throw new ApiError(409, 'QR_EXPIRED', 'This transfer QR code has expired.');
      if (tokenRow.receiver_id === u.id) throw new ApiError(409, 'SELF_TRANSFER', 'You cannot transfer funds to your own wallet.');

      // Deadlock-free locking: always lock wallets in sorted user_id order.
      const balances = await lockTwoWallets(db, u.festId, u.id, tokenRow.receiver_id);
      const senderBal = balances.get(u.id);
      const receiverBal = balances.get(tokenRow.receiver_id);
      if (senderBal < input.amountPaise) {
        throw new ApiError(409, 'INSUFFICIENT_FUNDS', 'Insufficient mock wallet balance.');
      }
      if (receiverBal + input.amountPaise > MAX_BALANCE) {
        throw new ApiError(409, 'BALANCE_LIMIT', 'Receiver wallet would exceed the ₹1,00,000 balance limit.');
      }

      const nextSender = senderBal - input.amountPaise;
      const nextReceiver = receiverBal + input.amountPaise;
      const transferId = randomUUID();

      await db.query('UPDATE wallets SET balance_paise = $3 WHERE fest_id = $1 AND user_id = $2', [u.festId, u.id, nextSender]);
      await db.query('UPDATE wallets SET balance_paise = $3 WHERE fest_id = $1 AND user_id = $2', [u.festId, tokenRow.receiver_id, nextReceiver]);
      await db.query(
        'UPDATE wallet_transfer_tokens SET used_at = clock_timestamp(), used_by = $2 WHERE id = $1',
        [tokenRow.id, u.id],
      );
      await db.query(
        `INSERT INTO wallet_transfers (id, fest_id, token_id, sender_id, receiver_id, amount_paise, request_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [transferId, u.festId, tokenRow.id, u.id, tokenRow.receiver_id, input.amountPaise, input.requestId],
      );
      await db.query(
        `INSERT INTO wallet_entries (id, fest_id, user_id, request_id, kind, amount_paise, balance_after_paise)
         VALUES ($1, $2, $3, $4, 'transfer_out', $5, $6)`,
        [randomUUID(), u.festId, u.id, input.requestId, input.amountPaise, nextSender],
      );
      await db.query(
        `INSERT INTO wallet_entries (id, fest_id, user_id, request_id, kind, amount_paise, balance_after_paise)
         VALUES ($1, $2, $3, $4, 'transfer_in', $5, $6)`,
        [randomUUID(), u.festId, tokenRow.receiver_id, randomUUID(), input.amountPaise, nextReceiver],
      );
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'wallet_transfer_completed', 'wallet_transfer', $3)`,
        [u.festId, u.id, transferId],
      );

      return {
        transferId,
        receiverName: tokenRow.receiver_name,
        amountPaise: input.amountPaise,
        balancePaise: nextSender,
        replayed: false,
      };
    });

    res.status(result.replayed ? 200 : 201).json(result);
  });

  // Caller's own sent/received transfers (no QR tokens returned).
  router.get('/wallet/transfers', authenticate, allow('attendee', 'outsider'), async (_req, res) => {
    const u = principal(res);
    const result = await pool.query<{
      id: string;
      sender_id: string;
      sender_name: string;
      receiver_id: string;
      receiver_name: string;
      amount_paise: number;
      reversed_at: Date | null;
      reversal_reason: string | null;
      created_at: Date;
    }>(
      `SELECT t.id, t.sender_id, s.display_name AS sender_name,
              t.receiver_id, r.display_name AS receiver_name,
              t.amount_paise, t.reversed_at, t.reversal_reason, t.created_at
       FROM wallet_transfers t
       JOIN users s ON s.id = t.sender_id
       JOIN users r ON r.id = t.receiver_id
       WHERE t.fest_id = $1 AND (t.sender_id = $2 OR t.receiver_id = $2)
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT 50`,
      [u.festId, u.id],
    );
    res.json({
      items: result.rows.map(row => ({
        id: row.id,
        direction: row.sender_id === u.id ? 'sent' : 'received',
        counterpartyName: row.sender_id === u.id ? row.receiver_name : row.sender_name,
        amountPaise: row.amount_paise,
        reversedAt: row.reversed_at ? row.reversed_at.toISOString() : null,
        reversalReason: row.reversal_reason,
        createdAt: row.created_at.toISOString(),
      })),
    });
  });

  // Admin: list all fest transfers for oversight and reversal.
  router.get('/admin/transfers', authenticate, allow('admin'), async (_req, res) => {
    const u = principal(res);
    const result = await pool.query<{
      id: string;
      sender_name: string;
      receiver_name: string;
      amount_paise: number;
      reversed_at: Date | null;
      reversal_reason: string | null;
      created_at: Date;
    }>(
      `SELECT t.id, s.display_name AS sender_name, r.display_name AS receiver_name,
              t.amount_paise, t.reversed_at, t.reversal_reason, t.created_at
       FROM wallet_transfers t
       JOIN users s ON s.id = t.sender_id
       JOIN users r ON r.id = t.receiver_id
       WHERE t.fest_id = $1
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT 100`,
      [u.festId],
    );
    res.json({
      items: result.rows.map(row => ({
        id: row.id,
        senderName: row.sender_name,
        receiverName: row.receiver_name,
        amountPaise: row.amount_paise,
        reversedAt: row.reversed_at ? row.reversed_at.toISOString() : null,
        reversalReason: row.reversal_reason,
        createdAt: row.created_at.toISOString(),
      })),
    });
  });

  // Admin: safely reverse a completed transfer without ever pushing any wallet negative.
  router.post('/admin/transfers/:id/reverse', authenticate, allow('admin'), async (req, res) => {
    const u = principal(res);
    const transferId = parse(uuid, req.params.id);
    const { reason } = parse(reverseInput, req.body);

    const outcome = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      const row = (
        await db.query<{
          id: string;
          sender_id: string;
          receiver_id: string;
          amount_paise: number;
          reversed_at: Date | null;
        }>(
          `SELECT id, sender_id, receiver_id, amount_paise, reversed_at
           FROM wallet_transfers
           WHERE id = $1 AND fest_id = $2
           FOR UPDATE`,
          [transferId, u.festId],
        )
      ).rows[0];
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'Transfer not found.');
      if (row.reversed_at) throw new ApiError(409, 'ALREADY_REVERSED', 'This transfer has already been reversed.');

      const balances = await lockTwoWallets(db, u.festId, row.sender_id, row.receiver_id);
      const receiverBal = balances.get(row.receiver_id);
      const senderBal = balances.get(row.sender_id);
      if (receiverBal < row.amount_paise) {
        throw new ApiError(409, 'INSUFFICIENT_FUNDS', 'Recipient no longer has enough balance to reverse this transfer safely.');
      }
      if (senderBal + row.amount_paise > MAX_BALANCE) {
        throw new ApiError(409, 'BALANCE_LIMIT', 'Reversal would push the sender wallet above ₹1,00,000.');
      }

      const nextReceiver = receiverBal - row.amount_paise;
      const nextSender = senderBal + row.amount_paise;

      await db.query('UPDATE wallets SET balance_paise = $3 WHERE fest_id = $1 AND user_id = $2', [u.festId, row.receiver_id, nextReceiver]);
      await db.query('UPDATE wallets SET balance_paise = $3 WHERE fest_id = $1 AND user_id = $2', [u.festId, row.sender_id, nextSender]);
      await db.query(
        `UPDATE wallet_transfers
         SET reversed_at = clock_timestamp(), reversed_by = $2, reversal_reason = $3
         WHERE id = $1`,
        [row.id, u.id, reason],
      );
      await db.query(
        `INSERT INTO wallet_entries (id, fest_id, user_id, request_id, kind, amount_paise, balance_after_paise)
         VALUES ($1, $2, $3, $4, 'transfer_reversal_out', $5, $6)`,
        [randomUUID(), u.festId, row.receiver_id, randomUUID(), row.amount_paise, nextReceiver],
      );
      await db.query(
        `INSERT INTO wallet_entries (id, fest_id, user_id, request_id, kind, amount_paise, balance_after_paise)
         VALUES ($1, $2, $3, $4, 'transfer_reversal_in', $5, $6)`,
        [randomUUID(), u.festId, row.sender_id, randomUUID(), row.amount_paise, nextSender],
      );
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'wallet_transfer_reversed', 'wallet_transfer', $3)`,
        [u.festId, u.id, row.id],
      );

      return { transferId: row.id, amountPaise: row.amount_paise, reversed: true };
    });

    res.json(outcome);
  });

  return router;
}
