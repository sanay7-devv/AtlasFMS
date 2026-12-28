import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from './db.ts';
import { ApiError, parse, principal } from './http.ts';
import { decryptEntryCode, encryptEntryCode, newEntryCode, showPassPattern } from './entry-code.ts';
import { hashToken, type Role } from './security.ts';

const uuid = z.string().uuid();
const categorySchema = z.enum(['event', 'proshow', 'comedy']);
const registerInput = z.object({ requestId: uuid }).strict();
const verifyInput = z.object({ code: z.string().trim().regex(showPassPattern, 'Invalid show pass code.'), category: categorySchema }).strict();
const checkinInput = verifyInput.extend({ requestId: uuid }).strict();

type ShowRow = {
  id: string;
  fest_id: string;
  event_id: string;
  user_id: string;
  status: 'confirmed' | 'waitlisted';
  category: 'event' | 'proshow' | 'comedy';
  title: string;
  venue_name: string;
  ends_at: Date;
  checked_at: Date | null;
  holder_name: string;
};

export function eventRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
  key: Buffer | null,
) {
  const router = Router();
  const ready: RequestHandler = (_req, _res, next) =>
    key ? next() : next(new ApiError(503, 'KEY_MISSING', 'Pass encryption key has not been configured.'));

  // Public read-only catalogue for the pre-sign-in landing page (no PII, no tokens).
  router.get('/public/events', async (_req, res) => {
    const result = await pool.query<{
      id: string; title: string; category: 'event' | 'proshow' | 'comedy'; venue_name: string;
      starts_at: string; ends_at: string; student_fee_paise: number; outsider_fee_paise: number;
      capacity: number; confirmed_count: string;
    }>(`
      SELECT e.id, e.title, e.category, e.venue_name, e.starts_at, e.ends_at,
             e.student_fee_paise, e.outsider_fee_paise, e.capacity,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.status = 'confirmed') AS confirmed_count
      FROM fest_events e
      ORDER BY e.starts_at ASC, e.title ASC
      LIMIT 20
    `);
    res.json({
      events: result.rows.map(row => ({
        id: row.id,
        title: row.title,
        category: row.category,
        venueName: row.venue_name,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        capacity: row.capacity,
        remainingSeats: Math.max(0, row.capacity - Number(row.confirmed_count)),
        studentFeePaise: row.student_fee_paise,
        outsiderFeePaise: row.outsider_fee_paise,
      })),
    });
  });

  // List fest events and shows with caller-specific server-computed fee and registration state.
  router.get('/events', authenticate, allow('attendee', 'outsider', 'gate', 'admin'), async (_req, res) => {
    const u = principal(res);
    const result = await pool.query<{
      id: string; title: string; category: 'event' | 'proshow' | 'comedy'; venue_name: string;
      starts_at: string; ends_at: string; student_fee_paise: number; outsider_fee_paise: number;
      capacity: number; confirmed_count: string; waitlisted_count: string;
      pass_id: string | null; pass_status: 'confirmed' | 'waitlisted' | null;
      fee_paid_paise: number | null; checked_at: string | null;
    }>(`
      SELECT e.id, e.title, e.category, e.venue_name, e.starts_at, e.ends_at,
             e.student_fee_paise, e.outsider_fee_paise, e.capacity,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.status = 'confirmed') AS confirmed_count,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.status = 'waitlisted') AS waitlisted_count,
             mp.id AS pass_id, mp.status AS pass_status, mp.fee_paid_paise, mp.checked_at
      FROM fest_events e
      LEFT JOIN event_passes mp ON mp.event_id = e.id AND mp.user_id = $2
      WHERE e.fest_id = $1
      ORDER BY e.starts_at ASC, e.title ASC
    `, [u.festId, u.id]);

    const events = result.rows.map(row => {
      const confirmed = Number(row.confirmed_count);
      const waitlisted = Number(row.waitlisted_count);
      const myFeePaise = u.role === 'outsider' ? row.outsider_fee_paise : row.student_fee_paise;
      return {
        id: row.id,
        title: row.title,
        category: row.category,
        venueName: row.venue_name,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        capacity: row.capacity,
        confirmedCount: confirmed,
        waitlistedCount: waitlisted,
        remainingSeats: Math.max(0, row.capacity - confirmed),
        studentFeePaise: row.student_fee_paise,
        outsiderFeePaise: row.outsider_fee_paise,
        myFeePaise,
        myPass: row.pass_id ? {
          id: row.pass_id,
          status: row.pass_status!,
          feePaidPaise: row.fee_paid_paise ?? 0,
          checkedAt: row.checked_at,
        } : null,
      };
    });
    res.json({ events });
  });

  // Register for an event or buy a mock proshow/comedy pass atomically.
  router.post('/events/:id/register', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const eventId = parse(uuid, req.params.id);
    const input = parse(registerInput, req.body);
    const u = principal(res);

    const outcome = await transaction(pool, async db => {
      // Lock the event row to serialize seat counts and waitlist ordering.
      const eventRow = (await db.query<{
        id: string; fest_id: string; category: 'event' | 'proshow' | 'comedy';
        student_fee_paise: number; outsider_fee_paise: number; capacity: number;
      }>(`
        SELECT id, fest_id, category, student_fee_paise, outsider_fee_paise, capacity
        FROM fest_events WHERE id = $1 AND fest_id = $2 FOR UPDATE
      `, [eventId, u.festId])).rows[0];
      if (!eventRow) throw new ApiError(404, 'NOT_FOUND', 'Event not found.');

      const festRow = (await db.query<{ open: boolean; closed_at: Date | null }>(`
        SELECT clock_timestamp() < ends_at AND closed_at IS NULL AS open, closed_at
        FROM fests WHERE id = $1
      `, [u.festId])).rows[0];
      if (!festRow?.open) {
        throw new ApiError(409, 'FEST_CLOSED', festRow?.closed_at
          ? 'The fest window has been closed by the administrator.'
          : 'Registrations are available while the demo fest is open.');
      }

      // Check idempotent retry first.
      const retryRow = (await db.query<{
        id: string; status: 'confirmed' | 'waitlisted'; fee_paid_paise: number;
      }>(`
        SELECT id, status, fee_paid_paise FROM event_passes
        WHERE user_id = $1 AND request_id = $2
      `, [u.id, input.requestId])).rows[0];
      if (retryRow) return { passId: retryRow.id, status: retryRow.status, feePaidPaise: retryRow.fee_paid_paise, replayed: true };

      // Check existing registration for this event.
      const existing = (await db.query<{ id: string }>(`
        SELECT id FROM event_passes WHERE event_id = $1 AND user_id = $2
      `, [eventId, u.id])).rows[0];
      if (existing) throw new ApiError(409, 'ALREADY_REGISTERED', 'You already have a pass or waitlist spot for this event.');

      const confirmedCount = Number((await db.query<{ count: string }>(`
        SELECT count(*)::text AS count FROM event_passes WHERE event_id = $1 AND status = 'confirmed'
      `, [eventId])).rows[0]!.count);

      const feePaise = u.role === 'outsider' ? eventRow.outsider_fee_paise : eventRow.student_fee_paise;
      const passId = randomUUID();

      if (confirmedCount >= eventRow.capacity) {
        await db.query(`
          INSERT INTO event_passes (id, fest_id, event_id, user_id, status, fee_paid_paise, request_id)
          VALUES ($1, $2, $3, $4, 'waitlisted', 0, $5)
        `, [passId, u.festId, eventId, u.id, input.requestId]);
        await db.query(`
          INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
          VALUES ($1, $2, 'event_waitlisted', 'event_pass', $3)
        `, [u.festId, u.id, passId]);
        return { passId, status: 'waitlisted' as const, feePaidPaise: 0, replayed: false };
      }

      if (feePaise > 0) {
        await db.query('INSERT INTO wallets (fest_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [u.festId, u.id]);
        const wallet = (await db.query<{ balance_paise: number }>(`
          SELECT balance_paise FROM wallets WHERE fest_id = $1 AND user_id = $2 FOR UPDATE
        `, [u.festId, u.id])).rows[0]!;
        if (wallet.balance_paise < feePaise) {
          throw new ApiError(409, 'INSUFFICIENT_FUNDS', 'Not enough mock wallet balance. Top up your wallet first.');
        }
        const after = wallet.balance_paise - feePaise;
        await db.query('UPDATE wallets SET balance_paise = $3 WHERE fest_id = $1 AND user_id = $2', [u.festId, u.id, after]);
        await db.query(`
          INSERT INTO wallet_entries (id, fest_id, user_id, request_id, kind, amount_paise, balance_after_paise)
          VALUES ($1, $2, $3, $4, 'event_pass', $5, $6)
        `, [randomUUID(), u.festId, u.id, input.requestId, feePaise, after]);
      }

      const code = newEntryCode('show');
      const tokenHash = hashToken(code);
      const encrypted = encryptEntryCode(code, passId, 'show', key!);
      await db.query(`
        INSERT INTO event_passes (id, fest_id, event_id, user_id, status, fee_paid_paise, token_hash, token_encrypted, request_id)
        VALUES ($1, $2, $3, $4, 'confirmed', $5, $6, $7, $8)
      `, [passId, u.festId, eventId, u.id, feePaise, tokenHash, encrypted, input.requestId]);
      await db.query(`
        INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'event_pass_issued', 'event_pass', $3)
      `, [u.festId, u.id, passId]);

      return { passId, status: 'confirmed' as const, feePaidPaise: feePaise, replayed: false };
    });

    res.status(outcome.replayed ? 200 : 201).json(outcome);
  });

  // Owner-only redisplay of a confirmed show/event pass QR code.
  router.get('/events/passes/:id/code', authenticate, allow('attendee', 'outsider'), ready, async (req, res) => {
    const passId = parse(uuid, req.params.id);
    const u = principal(res);
    const row = (await pool.query<{
      id: string; status: string; token_hash: string | null; token_encrypted: string | null;
      title: string; category: string; venue_name: string; starts_at: string; ends_at: string; checked_at: string | null;
    }>(`
      SELECT p.id, p.status, p.token_hash, p.token_encrypted, e.title, e.category, e.venue_name, e.starts_at, e.ends_at, p.checked_at
      FROM event_passes p JOIN fest_events e ON e.id = p.event_id
      WHERE p.id = $1 AND p.fest_id = $2 AND p.user_id = $3
    `, [passId, u.festId, u.id])).rows[0];
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Pass not found.');
    if (row.status !== 'confirmed' || !row.token_hash || !row.token_encrypted) {
      throw new ApiError(409, 'WAITLISTED', 'This registration is still on the waitlist and has no QR pass yet.');
    }
    const code = decryptEntryCode(row.token_encrypted, row.id, 'show', key!, row.token_hash);
    res.json({ code, title: row.title, category: row.category, venueName: row.venue_name, startsAt: row.starts_at, endsAt: row.ends_at, checkedAt: row.checked_at });
  });

  async function lookupShowPass(db: pg.Pool | pg.PoolClient, festId: string, code: string, expectedCategory: 'event' | 'proshow' | 'comedy', lock: boolean) {
    const suffix = lock ? ' FOR UPDATE OF p' : '';
    const row = (await db.query<ShowRow>(`
      SELECT p.id, p.fest_id, p.event_id, p.user_id, p.status, e.category, e.title, e.venue_name,
             e.ends_at, p.checked_at, u.display_name AS holder_name
      FROM event_passes p
      JOIN fest_events e ON e.id = p.event_id
      JOIN users u ON u.id = p.user_id
      WHERE p.token_hash = $1 AND p.fest_id = $2${suffix}
    `, [hashToken(code), festId])).rows[0];
    if (!row) throw new ApiError(404, 'PASS_INVALID', 'Show pass not found.');
    if (row.category !== expectedCategory) {
      throw new ApiError(409, 'WRONG_CATEGORY', `This is a ${row.category} pass, not a ${expectedCategory} pass.`);
    }
    if (row.status !== 'confirmed') throw new ApiError(409, 'WAITLISTED', 'Pass is waitlisted and cannot be admitted.');
    return row;
  }

  // Staff read-only verification for Proshow / Comedy / Event entry checkers.
  router.post('/gate/show-verify', authenticate, allow('gate'), ready, async (req, res) => {
    const input = parse(verifyInput, req.body);
    const u = principal(res);
    const festRow = (await pool.query<{ closed_at: Date | null; entry_paused_at: Date | null }>('SELECT closed_at, entry_paused_at FROM fests WHERE id = $1', [u.festId])).rows[0];
    if (festRow?.closed_at) throw new ApiError(409, 'FEST_CLOSED', 'The fest window has been closed by the administrator.');
    const row = await lookupShowPass(pool, u.festId, input.code, input.category, false);
    if (row.checked_at) throw new ApiError(409, 'ALREADY_CHECKED_IN', 'This show pass has already been used.');
    res.json({ passId: row.id, title: row.title, category: row.category, venueName: row.venue_name, holderName: row.holder_name, expiresAt: row.ends_at });
  });

  // Staff atomic check-in for Proshow / Comedy / Event entry checkers.
  router.post('/gate/show-checkin', authenticate, allow('gate'), ready, async (req, res) => {
    const input = parse(checkinInput, req.body);
    const u = principal(res);
    const receipt = await transaction(pool, async db => {
      const festRow = (await db.query<{ closed_at: Date | null }>('SELECT closed_at FROM fests WHERE id = $1', [u.festId])).rows[0];
      if (festRow?.closed_at) throw new ApiError(409, 'FEST_CLOSED', 'The fest window has been closed by the administrator.');
      const row = await lookupShowPass(db, u.festId, input.code, input.category, true);
      if (row.checked_at) throw new ApiError(409, 'ALREADY_CHECKED_IN', 'This show pass has already been used.');
      const checked = (await db.query<{ checked_at: string }>(`
        UPDATE event_passes SET checked_at = clock_timestamp(), checked_by = $2 WHERE id = $1 RETURNING checked_at
      `, [row.id, u.id])).rows[0]!;
      await db.query(`
        INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'show_checked_in', 'event_pass', $3)
      `, [u.festId, u.id, row.id]);
      return { passId: row.id, title: row.title, category: row.category, holderName: row.holder_name, checkedAt: checked.checked_at };
    });
    res.json({ receipt });
  });

  return router;
}
