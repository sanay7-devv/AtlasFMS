import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, forbidden, parse, principal } from '../../shared/http.ts';
import { decryptEntryCode, encryptEntryCode, newEntryCode, showPassPattern } from '../../shared/entry-code.ts';
import { hashToken, type Role } from '../../shared/security.ts';

const uuid = z.string().uuid();
const categorySchema = z.enum(['event', 'proshow', 'comedy']);
const registerInput = z.object({ requestId: uuid }).strict();
const verifyInput = z.object({ code: z.string().trim().regex(showPassPattern, 'Invalid show pass code.'), category: categorySchema }).strict();
const checkinInput = verifyInput.extend({ requestId: uuid }).strict();
const slotInput = z.object({
  venueId: uuid,
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  dayLabel: z.string().trim().max(40).optional(),
}).strict().superRefine((v, ctx) => {
  const start = Date.parse(v.startsAt), end = Date.parse(v.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'Slot end must be after start.' });
  }
});
const proposalInput = z.object({
  id: uuid,
  title: z.string().trim().min(1).max(120),
  category: categorySchema,
  description: z.string().trim().min(1).max(1500),
  prizePoolPaise: z.number().int().min(0).max(100000000),
  outsiderFeePaise: z.number().int().min(0).max(1000000),
  capacity: z.number().int().min(1).max(50000),
  slots: z.array(slotInput).min(1).max(10),
}).strict();
const proposalDecisionInput = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('approve') }).strict(),
  z.object({ decision: z.literal('reject'), reason: z.string().trim().min(1).max(500) }).strict(),
]);

type ShowRow = {
  id: string;
  fest_id: string;
  event_id: string;
  user_id: string;
  status: 'confirmed' | 'waitlisted';
  fee_paid_paise: number;
  capacity: number;
  category: 'event' | 'proshow' | 'comedy';
  title: string;
  venue_name: string;
  ends_at: Date;
  expired: boolean;
  checked_at: Date | null;
  checked_by: string | null;
  checked_request_id: string | null;
  holder_name: string;
};

// Seats occupied: every checked-in pass plus any confirmed paid pass (so paid outsiders keep their reserved seat without double-counting at check-in).
const OCCUPIED_PASS_SQL = `(checked_at IS NOT NULL OR (status = 'confirmed' AND fee_paid_paise > 0))`;

export function eventRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
  key: Buffer | null,
) {
  const router = Router();
  const ready: RequestHandler = (_req, _res, next) =>
    key ? next() : next(new ApiError(503, 'KEY_MISSING', 'Pass encryption key has not been configured.'));

  // Public read-only catalogue for the pre-sign-in landing page (published events only, no PII, no tokens).
  router.get('/public/events', async (_req, res) => {
    const result = await pool.query<{
      id: string; title: string; category: 'event' | 'proshow' | 'comedy'; venue_name: string;
      starts_at: string; ends_at: string; student_fee_paise: number; outsider_fee_paise: number;
      capacity: number; confirmed_count: string; checked_in_count: string; occupied_count: string;
      description: string; prize_pool_paise: number;
      is_sample: boolean; venue_code: string | null; club_name: string | null;
    }>(`
      SELECT e.id, e.title, e.category, e.venue_name, e.starts_at, e.ends_at,
             e.student_fee_paise, e.outsider_fee_paise, e.capacity,
             e.description, e.prize_pool_paise, e.is_sample,
             v.code AS venue_code, c.name AS club_name,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.status = 'confirmed') AS confirmed_count,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.checked_at IS NOT NULL) AS checked_in_count,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND ${OCCUPIED_PASS_SQL.replace(/checked_at|status|fee_paid_paise/g, m => 'p.' + m)}) AS occupied_count
      FROM fest_events e
      LEFT JOIN venues v ON v.id = e.venue_id
      LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.status = 'published'
      ORDER BY e.starts_at ASC, e.title ASC
      LIMIT 50
    `);
    res.json({
      events: result.rows.map(row => ({
        id: row.id,
        title: row.title,
        category: row.category,
        venueName: row.venue_name,
        venueCode: row.venue_code,
        clubName: row.club_name,
        description: row.description,
        prizePoolPaise: row.prize_pool_paise,
        isSample: row.is_sample,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        capacity: row.capacity,
        confirmedCount: Number(row.confirmed_count),
        checkedInCount: Number(row.checked_in_count),
        remainingSeats: Math.max(0, row.capacity - Number(row.occupied_count)),
        studentFeePaise: 0,
        outsiderFeePaise: row.outsider_fee_paise,
      })),
    });
  });

  // List published fest events and shows with caller-specific server-computed fee and registration state.
  router.get('/events', authenticate, allow('attendee', 'outsider', 'gate', 'admin'), async (_req, res) => {
    const u = principal(res);
    const result = await pool.query<{
      id: string; title: string; category: 'event' | 'proshow' | 'comedy'; venue_name: string;
      starts_at: string; ends_at: string; student_fee_paise: number; outsider_fee_paise: number;
      capacity: number; confirmed_count: string; waitlisted_count: string; checked_in_count: string; occupied_count: string;
      description: string; prize_pool_paise: number; is_sample: boolean;
      venue_code: string | null; club_name: string | null;
      pass_id: string | null; pass_status: 'confirmed' | 'waitlisted' | null;
      fee_paid_paise: number | null; checked_at: string | null;
    }>(`
      SELECT e.id, e.title, e.category, e.venue_name, e.starts_at, e.ends_at,
             e.student_fee_paise, e.outsider_fee_paise, e.capacity,
             e.description, e.prize_pool_paise, e.is_sample,
             v.code AS venue_code, c.name AS club_name,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.status = 'confirmed') AS confirmed_count,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.status = 'waitlisted') AS waitlisted_count,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND p.checked_at IS NOT NULL) AS checked_in_count,
             (SELECT count(*)::text FROM event_passes p WHERE p.event_id = e.id AND ${OCCUPIED_PASS_SQL.replace(/checked_at|status|fee_paid_paise/g, m => 'p.' + m)}) AS occupied_count,
             mp.id AS pass_id, mp.status AS pass_status, mp.fee_paid_paise, mp.checked_at
      FROM fest_events e
      LEFT JOIN venues v ON v.id = e.venue_id
      LEFT JOIN clubs c ON c.id = e.club_id
      LEFT JOIN event_passes mp ON mp.event_id = e.id AND mp.user_id = $2
      WHERE e.fest_id = $1 AND e.status = 'published'
      ORDER BY e.starts_at ASC, e.title ASC
    `, [u.festId, u.id]);

    const events = result.rows.map(row => {
      const confirmed = Number(row.confirmed_count);
      const waitlisted = Number(row.waitlisted_count);
      const checkedIn = Number(row.checked_in_count);
      const occupied = Number(row.occupied_count);
      const myFeePaise = u.role === 'outsider' ? row.outsider_fee_paise : 0;
      return {
        id: row.id,
        title: row.title,
        category: row.category,
        venueName: row.venue_name,
        venueCode: row.venue_code,
        clubName: row.club_name,
        description: row.description,
        prizePoolPaise: row.prize_pool_paise,
        isSample: row.is_sample,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        capacity: row.capacity,
        confirmedCount: confirmed,
        checkedInCount: checkedIn,
        waitlistedCount: waitlisted,
        remainingSeats: Math.max(0, row.capacity - occupied),
        studentFeePaise: 0,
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

  // List event proposals (club sees own; admin sees all, pending first).
  router.get('/event-proposals', authenticate, allow('organiser', 'admin'), async (_req, res) => {
    const u = principal(res);
    const result = await pool.query<{
      id: string; title: string; category: 'event' | 'proshow' | 'comedy';
      description: string; prize_pool_paise: number; outsider_fee_paise: number;
      capacity: number; status: 'draft' | 'pending' | 'published' | 'rejected';
      venue_name: string; starts_at: string; ends_at: string;
      club_id: string | null; club_name: string | null;
      rejection_reason: string | null; decided_at: string | null;
      is_sample: boolean; created_at: string;
    }>(`
      SELECT e.id, e.title, e.category, e.description, e.prize_pool_paise, e.outsider_fee_paise,
             e.capacity, e.status, e.venue_name, e.starts_at, e.ends_at,
             e.club_id, c.name AS club_name, e.rejection_reason, e.decided_at,
             e.is_sample, e.created_at
      FROM fest_events e
      LEFT JOIN clubs c ON c.id = e.club_id
      WHERE e.fest_id = $1 AND ($2::uuid IS NULL OR e.club_id = $2)
      ORDER BY CASE WHEN e.status = 'pending' THEN 0 ELSE 1 END, e.created_at DESC, e.id
    `, [u.festId, u.role === 'admin' ? null : u.clubId]);

    const eventIds = result.rows.map(r => r.id);
    const slotsResult = eventIds.length
      ? await pool.query<{
          id: string; event_id: string; venue_id: string | null; venue_name: string | null;
          venue_code: string | null; booking_request_id: string | null; day_label: string;
          starts_at: string; ends_at: string; conflict: boolean;
        }>(`
          SELECT s.id, s.event_id, s.venue_id, v.name AS venue_name, v.code AS venue_code,
                 s.booking_request_id, s.day_label, s.starts_at, s.ends_at,
                 EXISTS(
                   SELECT 1 FROM booking_requests other
                   WHERE other.fest_id = s.fest_id
                     AND other.venue_id = s.venue_id
                     AND (s.booking_request_id IS NULL OR other.id <> s.booking_request_id)
                     AND other.status = 'approved'
                     AND other.starts_at < s.ends_at
                     AND other.ends_at > s.starts_at
                 ) AS conflict
          FROM event_slots s
          LEFT JOIN venues v ON v.id = s.venue_id
          WHERE s.fest_id = $1 AND s.event_id = ANY($2::uuid[])
          ORDER BY s.starts_at ASC
        `, [u.festId, eventIds])
      : { rows: [] };

    const slotsByEvent = new Map<string, typeof slotsResult.rows>();
    for (const s of slotsResult.rows) {
      const list = slotsByEvent.get(s.event_id) ?? [];
      list.push(s);
      slotsByEvent.set(s.event_id, list);
    }

    res.json({
      proposals: result.rows.map(row => ({
        id: row.id,
        title: row.title,
        category: row.category,
        description: row.description,
        prizePoolPaise: row.prize_pool_paise,
        outsiderFeePaise: row.outsider_fee_paise,
        capacity: row.capacity,
        status: row.status,
        venueName: row.venue_name,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        clubId: row.club_id,
        clubName: row.club_name ?? 'Admin / Fest',
        rejectionReason: row.rejection_reason,
        decidedAt: row.decided_at,
        isSample: row.is_sample,
        createdAt: row.created_at,
        slots: (slotsByEvent.get(row.id) ?? []).map(s => ({
          id: s.id,
          venueId: s.venue_id,
          venueName: s.venue_name,
          venueCode: s.venue_code,
          dayLabel: s.day_label,
          startsAt: s.starts_at,
          endsAt: s.ends_at,
          conflict: s.conflict,
        })),
      })),
    });
  });

  // Club submits a single- or multi-slot event proposal (not visible to students/outsiders until admin publishes).
  router.post('/event-proposals', authenticate, allow('organiser'), async (req, res) => {
    const u = principal(res);
    if (!u.clubId) throw forbidden();
    const input = parse(proposalInput, req.body);

    const outcome = await transaction(pool, async db => {
      const existing = await db.query('SELECT id, club_id FROM fest_events WHERE id = $1 AND fest_id = $2', [input.id, u.festId]);
      if (existing.rowCount) {
        if (existing.rows[0].club_id !== u.clubId) throw new ApiError(409, 'REQUEST_ID_USED', 'Proposal ID already used.');
        return { id: input.id, created: false };
      }

      const festRow = (await db.query<{ starts_at: Date; ends_at: Date }>('SELECT starts_at, ends_at FROM fests WHERE id = $1', [u.festId])).rows[0];
      if (!festRow) throw new ApiError(404, 'NOT_FOUND', 'Fest not found.');

      const festStart = festRow.starts_at.getTime();
      const festEnd = festRow.ends_at.getTime();

      // Validate every slot's venue existence, capacity, and fest window.
      const resolvedSlots: Array<{
        venueId: string; venueName: string; startsAt: string; endsAt: string; dayLabel: string; bookingId: string; slotId: string;
      }> = [];
      for (const s of input.slots) {
        const startMs = Date.parse(s.startsAt), endMs = Date.parse(s.endsAt);
        if (startMs < festStart || endMs > festEnd) {
          throw new ApiError(400, 'FEST_WINDOW', 'Every slot must be within the fest dates.');
        }
        const vRow = (await db.query<{ id: string; name: string; capacity: number }>(
          'SELECT id, name, capacity FROM venues WHERE fest_id = $1 AND id = $2',
          [u.festId, s.venueId],
        )).rows[0];
        if (!vRow) throw new ApiError(404, 'NOT_FOUND', 'Selected venue not found.');
        if (input.capacity > vRow.capacity) {
          throw new ApiError(400, 'CAPACITY', `Expected headcount (${input.capacity}) exceeds ${vRow.name} capacity (${vRow.capacity}).`);
        }
        resolvedSlots.push({
          venueId: vRow.id,
          venueName: vRow.name,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          dayLabel: s.dayLabel ?? '',
          bookingId: randomUUID(),
          slotId: randomUUID(),
        });
      }

      // Check internal overlap between slots of the same proposal for the same venue.
      for (let i = 0; i < resolvedSlots.length; i++) {
        for (let j = i + 1; j < resolvedSlots.length; j++) {
          const a = resolvedSlots[i]!, b = resolvedSlots[j]!;
          if (a.venueId === b.venueId && Date.parse(a.startsAt) < Date.parse(b.endsAt) && Date.parse(a.endsAt) > Date.parse(b.startsAt)) {
            throw new ApiError(400, 'SLOT_OVERLAP', 'Two slots in this proposal overlap at the same venue.');
          }
        }
      }

      const sorted = [...resolvedSlots].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
      const firstSlot = sorted[0]!;
      const lastSlot = sorted[sorted.length - 1]!;

      await db.query(`
        INSERT INTO booking_requests (id, fest_id, venue_id, club_id, requested_by, starts_at, ends_at, purpose, headcount, requirements, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
      `, [firstSlot.bookingId, u.festId, firstSlot.venueId, u.clubId, u.id, firstSlot.startsAt, firstSlot.endsAt, input.title, input.capacity, input.description.slice(0, 1000)]);

      for (const s of sorted.slice(1)) {
        await db.query(`
          INSERT INTO booking_requests (id, fest_id, venue_id, club_id, requested_by, starts_at, ends_at, purpose, headcount, requirements, status)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending')
        `, [s.bookingId, u.festId, s.venueId, u.clubId, u.id, s.startsAt, s.endsAt, input.title, input.capacity, input.description.slice(0, 1000)]);
      }

      await db.query(`
        INSERT INTO fest_events (
          id, fest_id, title, category, venue_name, venue_id, booking_request_id,
          starts_at, ends_at, student_fee_paise, outsider_fee_paise, capacity,
          status, club_id, created_by, description, prize_pool_paise, is_sample
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10, $11, 'pending', $12, $13, $14, $15, false)
      `, [
        input.id, u.festId, input.title, input.category,
        sorted.length > 1 ? `${firstSlot.venueName} (+${sorted.length - 1} more)` : firstSlot.venueName,
        firstSlot.venueId, firstSlot.bookingId,
        firstSlot.startsAt, lastSlot.endsAt,
        input.outsiderFeePaise, input.capacity,
        u.clubId, u.id, input.description, input.prizePoolPaise,
      ]);

      for (const s of sorted) {
        await db.query(`
          INSERT INTO event_slots (id, fest_id, event_id, venue_id, booking_request_id, day_label, starts_at, ends_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `, [s.slotId, u.festId, input.id, s.venueId, s.bookingId, s.dayLabel, s.startsAt, s.endsAt]);
      }

      await db.query(`
        INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'event_proposed', 'event', $3)
      `, [u.festId, u.id, input.id]);

      return { id: input.id, created: true };
    });

    res.status(outcome.created ? 201 : 200).json({ id: outcome.id, status: 'pending' });
  });

  // Admin atomically verifies, approves & publishes (or rejects) an event proposal and all its venue slots.
  router.post('/event-proposals/:id/decision', authenticate, allow('admin'), async (req, res) => {
    const eventId = parse(uuid, req.params.id);
    const input = parse(proposalDecisionInput, req.body);
    const u = principal(res);

    const outcome = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      const found = (await db.query<{
        id: string; status: string; capacity: number; rejection_reason: string | null;
      }>('SELECT id, status, capacity, rejection_reason FROM fest_events WHERE fest_id = $1 AND id = $2', [u.festId, eventId])).rows[0];
      if (!found) throw new ApiError(404, 'NOT_FOUND', 'Event proposal not found.');

      const slots = (await db.query<{
        id: string; venue_id: string | null; booking_request_id: string | null; starts_at: Date; ends_at: Date;
      }>('SELECT id, venue_id, booking_request_id, starts_at, ends_at FROM event_slots WHERE fest_id = $1 AND event_id = $2', [u.festId, eventId])).rows;

      // Deadlock-free locking: lock unique venues in sorted ascending UUID order.
      const venueIds = [...new Set(slots.map(s => s.venue_id).filter((v): v is string => Boolean(v)))].sort();
      const capacityByVenue = new Map<string, number>();
      for (const vid of venueIds) {
        const vRow = (await db.query<{ id: string; capacity: number }>('SELECT id, capacity FROM venues WHERE fest_id = $1 AND id = $2 FOR UPDATE', [u.festId, vid])).rows[0];
        if (!vRow) throw new ApiError(404, 'NOT_FOUND', 'Referenced venue no longer exists.');
        capacityByVenue.set(vRow.id, vRow.capacity);
      }

      const ev = (await db.query<{ status: string; capacity: number; rejection_reason: string | null }>(
        'SELECT status, capacity, rejection_reason FROM fest_events WHERE fest_id = $1 AND id = $2 FOR UPDATE',
        [u.festId, eventId],
      )).rows[0]!;
      const target = input.decision === 'approve' ? 'published' : 'rejected';
      if (ev.status === target && (target === 'published' || ev.rejection_reason === (input.decision === 'reject' ? input.reason : null))) {
        return { status: target };
      }
      if (ev.status !== 'pending') {
        throw new ApiError(409, 'ALREADY_DECIDED', 'This proposal has already been decided.');
      }

      const bookingIds = slots.map(s => s.booking_request_id).filter((v): v is string => Boolean(v));
      if (input.decision === 'approve') {
        for (const s of slots) {
          if (!s.venue_id) continue;
          const cap = capacityByVenue.get(s.venue_id)!;
          if (ev.capacity > cap) {
            throw new ApiError(409, 'CAPACITY', 'Venue capacity is lower than expected headcount.');
          }
          const conflict = await db.query(`
            SELECT 1 FROM booking_requests
            WHERE fest_id = $1 AND venue_id = $2
              AND status = 'approved'
              AND ($3::uuid IS NULL OR id <> $3)
              AND starts_at < $4 AND ends_at > $5
            LIMIT 1
          `, [u.festId, s.venue_id, s.booking_request_id, s.ends_at, s.starts_at]);
          if (conflict.rowCount) {
            throw new ApiError(409, 'BOOKING_CONFLICT', 'One or more slots overlap an approved booking.');
          }
        }
        if (bookingIds.length) {
          await db.query(`
            UPDATE booking_requests SET status = 'approved', decided_by = $2, decided_at = now(), rejection_reason = NULL
            WHERE fest_id = $1 AND id = ANY($3::uuid[])
          `, [u.festId, u.id, bookingIds]);
        }
        await db.query(`
          UPDATE fest_events SET status = 'published', decided_by = $2, decided_at = now(), rejection_reason = NULL
          WHERE fest_id = $1 AND id = $3
        `, [u.festId, u.id, eventId]);
      } else {
        if (bookingIds.length) {
          await db.query(`
            UPDATE booking_requests SET status = 'rejected', decided_by = $2, decided_at = now(), rejection_reason = $4
            WHERE fest_id = $1 AND id = ANY($3::uuid[])
          `, [u.festId, u.id, bookingIds, input.reason]);
        }
        await db.query(`
          UPDATE fest_events SET status = 'rejected', decided_by = $2, decided_at = now(), rejection_reason = $4
          WHERE fest_id = $1 AND id = $3
        `, [u.festId, u.id, eventId, input.reason]);
      }

      await db.query(`
        INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
        VALUES ($1, $2, $3, 'event', $4)
      `, [u.festId, u.id, 'event_' + target, eventId]);

      return { status: target };
    });

    res.json(outcome);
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
        FROM fest_events WHERE id = $1 AND fest_id = $2 AND status = 'published' FOR UPDATE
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

      // Count seats occupied by checked-in passes or confirmed paid outsider holds.
      // Free student/outsider QRs do NOT consume a seat until verified and checked in at the gate.
      const occupiedCount = Number((await db.query<{ count: string }>(`
        SELECT count(*)::text AS count FROM event_passes WHERE event_id = $1 AND ${OCCUPIED_PASS_SQL}
      `, [eventId])).rows[0]!.count);

      // Students always register and enter free; only outsiders pay event fees.
      const feePaise = u.role === 'outsider' ? eventRow.outsider_fee_paise : 0;
      const passId = randomUUID();

      if (occupiedCount >= eventRow.capacity) {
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
      SELECT p.id, p.fest_id, p.event_id, p.user_id, p.status, p.fee_paid_paise, e.capacity,
             e.category, e.title, e.venue_name,
             e.ends_at, (clock_timestamp() >= e.ends_at) AS expired,
             p.checked_at, p.checked_by, p.checked_request_id, u.display_name AS holder_name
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

  async function countOccupiedSeats(db: pg.Pool | pg.PoolClient, eventId: string): Promise<number> {
    const r = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM event_passes WHERE event_id = $1 AND ${OCCUPIED_PASS_SQL}`,
      [eventId],
    );
    return Number(r.rows[0]!.count);
  }

  // Staff read-only verification for Proshow / Comedy / Event entry checkers.
  router.post('/gate/show-verify', authenticate, allow('gate'), ready, async (req, res) => {
    const input = parse(verifyInput, req.body);
    const u = principal(res);
    const festRow = (await pool.query<{ closed_at: Date | null; entry_paused_at: Date | null }>('SELECT closed_at, entry_paused_at FROM fests WHERE id = $1', [u.festId])).rows[0];
    if (festRow?.closed_at) throw new ApiError(409, 'FEST_CLOSED', 'The fest window has been closed by the administrator.');
    const row = await lookupShowPass(pool, u.festId, input.code, input.category, false);
    if (row.checked_at) throw new ApiError(409, 'ALREADY_CHECKED_IN', 'This show pass has already been used.');
    if (row.expired) throw new ApiError(409, 'EXPIRED', 'This show pass has expired.');
    // Paid passes already hold a reserved seat; free passes must check remaining capacity before admitting.
    if (row.fee_paid_paise === 0) {
      const occupiedCount = await countOccupiedSeats(pool, row.event_id);
      if (occupiedCount >= row.capacity) {
        throw new ApiError(409, 'EVENT_FULL', 'All seats for this event have been filled.');
      }
    }
    res.json({ passId: row.id, title: row.title, category: row.category, venueName: row.venue_name, holderName: row.holder_name, expiresAt: row.ends_at });
  });

  // Staff atomic check-in for Proshow / Comedy / Event entry checkers (idempotent by actor + requestId).
  router.post('/gate/show-checkin', authenticate, allow('gate'), ready, async (req, res) => {
    const input = parse(checkinInput, req.body);
    const u = principal(res);
    const outcome = await transaction(pool, async db => {
      // Lock fest_events BEFORE event_passes to match /events/:id/register lock order and prevent deadlocks.
      const passRef = (await db.query<{ event_id: string }>(
        'SELECT event_id FROM event_passes WHERE token_hash = $1 AND fest_id = $2',
        [hashToken(input.code), u.festId],
      )).rows[0];
      if (!passRef) throw new ApiError(404, 'PASS_INVALID', 'Show pass not found.');
      const eventRow = (await db.query<{ id: string; capacity: number }>(
        'SELECT id, capacity FROM fest_events WHERE id = $1 AND fest_id = $2 FOR UPDATE',
        [passRef.event_id, u.festId],
      )).rows[0];
      if (!eventRow) throw new ApiError(404, 'NOT_FOUND', 'Event not found.');

      const row = await lookupShowPass(db, u.festId, input.code, input.category, true);
      if (row.checked_at) {
        if (row.checked_by === u.id && row.checked_request_id === input.requestId) {
          return {
            replayed: true,
            receipt: { passId: row.id, title: row.title, category: row.category, holderName: row.holder_name, checkedAt: row.checked_at },
          };
        }
        throw new ApiError(409, 'ALREADY_CHECKED_IN', 'This show pass has already been used.');
      }
      const festRow = (await db.query<{ closed_at: Date | null }>('SELECT closed_at FROM fests WHERE id = $1', [u.festId])).rows[0];
      if (festRow?.closed_at) throw new ApiError(409, 'FEST_CLOSED', 'The fest window has been closed by the administrator.');
      if (row.expired) throw new ApiError(409, 'EXPIRED', 'This show pass has expired.');
      // Paid passes already reserve a seat; free passes consume a seat atomically on check-in.
      if (row.fee_paid_paise === 0) {
        const occupiedCount = await countOccupiedSeats(db, eventRow.id);
        if (occupiedCount >= eventRow.capacity) {
          throw new ApiError(409, 'EVENT_FULL', 'All seats for this event have been filled.');
        }
      }
      const checked = (await db.query<{ checked_at: string }>(`
        UPDATE event_passes SET checked_at = clock_timestamp(), checked_by = $2, checked_request_id = $3
        WHERE id = $1 RETURNING checked_at
      `, [row.id, u.id, input.requestId])).rows[0]!;
      await db.query(`
        INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
        VALUES ($1, $2, 'show_checked_in', 'event_pass', $3)
      `, [u.festId, u.id, row.id]);
      return {
        replayed: false,
        receipt: { passId: row.id, title: row.title, category: row.category, holderName: row.holder_name, checkedAt: checked.checked_at },
      };
    });
    res.status(outcome.replayed ? 200 : 201).json({ receipt: outcome.receipt, replayed: outcome.replayed });
  });

  return router;
}
