import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import { principal } from '../../shared/http.ts';

export type WorkspaceAlert = {
  id: string;
  title: string;
  detail: string;
  tone: 'info' | 'warning' | 'success' | 'danger';
  targetPage: string;
  createdAt: string;
};

const istShort = (value: Date | string) =>
  new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value)) + ' IST';

export function notificationRoutes(pool: pg.Pool, authenticate: RequestHandler) {
  const router = Router();

  router.get('/notifications', authenticate, async (_req, res) => {
    const u = principal(res);
    const items: WorkspaceAlert[] = [];

    if (u.role === 'admin') {
      const pending = await pool.query<{
        id: string;
        purpose: string;
        club_name: string;
        venue_name: string;
        starts_at: Date;
        created_at: Date;
      }>(
        `SELECT r.id, r.purpose, c.name AS club_name, v.name AS venue_name, r.starts_at, r.created_at
         FROM booking_requests r
         JOIN clubs c ON c.id = r.club_id
         JOIN venues v ON v.id = r.venue_id
         WHERE r.fest_id = $1 AND r.status = 'pending'
         ORDER BY r.created_at DESC
         LIMIT 10`,
        [u.festId],
      );
      for (const row of pending.rows) {
        items.push({
          id: `booking-pending-${row.id}`,
          title: `${row.club_name} requested ${row.venue_name}`,
          detail: `${row.purpose} · ${istShort(row.starts_at)}`,
          tone: 'warning',
          targetPage: 'requests',
          createdAt: row.created_at.toISOString(),
        });
      }
    } else if (u.role === 'organiser' && u.clubId) {
      const decided = await pool.query<{
        id: string;
        purpose: string;
        status: 'pending' | 'approved' | 'rejected';
        venue_name: string;
        starts_at: Date;
        updated_at: Date;
      }>(
        `SELECT r.id, r.purpose, r.status, v.name AS venue_name, r.starts_at, COALESCE(r.decided_at, r.created_at) AS updated_at
         FROM booking_requests r
         JOIN venues v ON v.id = r.venue_id
         WHERE r.fest_id = $1 AND r.club_id = $2
         ORDER BY COALESCE(r.decided_at, r.created_at) DESC
         LIMIT 8`,
        [u.festId, u.clubId],
      );
      for (const row of decided.rows) {
        items.push({
          id: `club-req-${row.id}`,
          title:
            row.status === 'approved'
              ? `Approved: ${row.venue_name}`
              : row.status === 'rejected'
                ? `Rejected: ${row.venue_name}`
                : `Pending: ${row.venue_name}`,
          detail: `${row.purpose} · ${istShort(row.starts_at)}`,
          tone: row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'danger' : 'warning',
          targetPage: 'requests',
          createdAt: row.updated_at.toISOString(),
        });
      }
    } else if (u.role === 'attendee' || u.role === 'outsider') {
      const liveEvents = await pool.query<{
        id: string;
        title: string;
        venue_name: string;
        starts_at: Date;
        started: boolean;
      }>(
        `SELECT id, title, venue_name, starts_at, (starts_at <= now()) AS started
         FROM fest_events
         WHERE fest_id = $1 AND status = 'published' AND starts_at <= now() + interval '6 hours' AND ends_at > now()
         ORDER BY starts_at ASC
         LIMIT 8`,
        [u.festId],
      );
      for (const row of liveEvents.rows) {
        items.push({
          id: `event-entry-${row.id}`,
          title: row.started ? `Entry started: ${row.title}` : `Starting soon: ${row.title}`,
          detail: `${row.venue_name} · ${istShort(row.starts_at)}`,
          tone: row.started ? 'success' : 'info',
          targetPage: 'events',
          createdAt: row.starts_at.toISOString(),
        });
      }

      const myPasses = await pool.query<{
        id: string;
        status: 'confirmed' | 'waitlisted';
        title: string;
        checked_at: Date | null;
        created_at: Date;
      }>(
        `SELECT p.id, p.status, e.title, p.checked_at, p.created_at
         FROM event_passes p
         JOIN fest_events e ON e.id = p.event_id
         WHERE p.fest_id = $1 AND p.user_id = $2
         ORDER BY p.created_at DESC
         LIMIT 5`,
        [u.festId, u.id],
      );
      for (const row of myPasses.rows) {
        if (row.checked_at) continue;
        items.push({
          id: `pass-${row.id}`,
          title: row.status === 'confirmed' ? `QR ready: ${row.title}` : `Waitlisted: ${row.title}`,
          detail:
            row.status === 'confirmed'
              ? 'Open Events & shows to display your entry QR code.'
              : 'You are in the waitlist queue; no fee was charged.',
          tone: row.status === 'confirmed' ? 'info' : 'warning',
          targetPage: 'events',
          createdAt: row.created_at.toISOString(),
        });
      }
    } else if (u.role === 'vendor' && u.vendorId) {
      const sales = await pool.query<{
        id: string;
        amount_paise: number;
        redeemed_at: Date;
      }>(
        `SELECT coupon_id::text AS id, amount_paise, redeemed_at
         FROM coupon_redemptions
         WHERE fest_id = $1 AND vendor_id = $2
         ORDER BY redeemed_at DESC
         LIMIT 6`,
        [u.festId, u.vendorId],
      );
      for (const row of sales.rows) {
        items.push({
          id: `sale-${row.id}`,
          title: `Coupon redeemed · ₹${(row.amount_paise / 100).toFixed(2)}`,
          detail: `Recorded at ${istShort(row.redeemed_at)}`,
          tone: 'success',
          targetPage: 'sales',
          createdAt: row.redeemed_at.toISOString(),
        });
      }
    } else if (u.role === 'gate') {
      const gateEvents = await pool.query<{
        id: string;
        title: string;
        category: 'event' | 'proshow' | 'comedy';
        venue_name: string;
        starts_at: Date;
        started: boolean;
      }>(
        `SELECT id, title, category, venue_name, starts_at, (starts_at <= now()) AS started
         FROM fest_events
         WHERE fest_id = $1 AND status = 'published' AND starts_at <= now() + interval '6 hours' AND ends_at > now()
         ORDER BY starts_at ASC
         LIMIT 6`,
        [u.festId],
      );
      for (const row of gateEvents.rows) {
        items.push({
          id: `gate-${row.id}`,
          title: row.started ? `Gate open: ${row.title}` : `Opening soon: ${row.title}`,
          detail: `${row.venue_name} · ${istShort(row.starts_at)}`,
          tone: row.started ? 'success' : 'info',
          targetPage: row.category === 'proshow' ? 'proshow' : row.category === 'comedy' ? 'comedy' : 'gate',
          createdAt: row.starts_at.toISOString(),
        });
      }
    }

    if (u.role === 'attendee' || u.role === 'outsider' || u.role === 'vendor' || u.role === 'gate') {
      const notices = await pool.query<{
        id: string;
        tag: string;
        title: string;
        tone: 'info' | 'highlight' | 'warning';
        pinned: boolean;
        published_at: Date | null;
        updated_at: Date;
      }>(
        `SELECT id, tag, title, tone, pinned, published_at, updated_at
         FROM announcements
         WHERE fest_id = $1 AND published = true AND $2 = ANY(target_roles)
         ORDER BY pinned DESC, COALESCE(published_at, updated_at) DESC
         LIMIT 5`,
        [u.festId, u.role],
      );
      for (const row of notices.rows) {
        const when = row.published_at ?? row.updated_at;
        items.push({
          id: `announcement-${row.id}`,
          title: row.pinned ? `Pinned: ${row.title}` : row.title,
          detail: `${row.tag} · ${istShort(when)}`,
          tone: row.tone === 'warning' ? 'warning' : 'info',
          targetPage: 'announcements',
          createdAt: when.toISOString(),
        });
      }
    }

    res.json({ items, unreadCount: items.length });
  });

  return router;
}
