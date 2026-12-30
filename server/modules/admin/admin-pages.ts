import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import { transaction } from '../../shared/db.ts';
import { principal } from '../../shared/http.ts';
import type { Role } from '../../shared/security.ts';

export function adminReadRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
) {
  const router = Router();

  router.get('/admin/sales', authenticate, allow('admin'), async (_req, res) => {
    const u = principal(res);
    const data = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const summary = (
        await db.query<{ total: string; count: number }>(
          `SELECT coalesce(sum(amount_paise), 0)::text AS total, count(*)::int AS count
           FROM (
             SELECT amount_paise FROM vendor_payments WHERE fest_id = $1
             UNION ALL
             SELECT amount_paise FROM coupon_redemptions WHERE fest_id = $1
           ) s`,
          [u.festId],
        )
      ).rows[0]!;
      const merchants = (
        await db.query<{ id: string; name: string; total: string; count: number }>(
          `SELECT v.id, v.name,
                  coalesce(sum(s.amount_paise), 0)::text AS total,
                  count(s.amount_paise)::int AS count
           FROM vendors v
           LEFT JOIN (
             SELECT fest_id, vendor_id, amount_paise FROM vendor_payments
             UNION ALL
             SELECT fest_id, vendor_id, amount_paise FROM coupon_redemptions
           ) s ON s.fest_id = v.fest_id AND s.vendor_id = v.id
           WHERE v.fest_id = $1
           GROUP BY v.id, v.name
           ORDER BY v.name`,
          [u.festId],
        )
      ).rows;
      const recent = (
        await db.query<{ id: string; vendor_name: string; amount_paise: number; redeemed_at: Date }>(
          `SELECT s.id, v.name AS vendor_name, s.amount_paise, s.redeemed_at
           FROM (
             SELECT id::text AS id, fest_id, vendor_id, amount_paise, paid_at AS redeemed_at FROM vendor_payments
             UNION ALL
             SELECT coupon_id::text AS id, fest_id, vendor_id, amount_paise, redeemed_at FROM coupon_redemptions
           ) s
           JOIN vendors v ON v.id = s.vendor_id
           WHERE s.fest_id = $1
           ORDER BY s.redeemed_at DESC
           LIMIT 25`,
          [u.festId],
        )
      ).rows;
      const updatedAt = (await db.query<{ at: Date }>('SELECT transaction_timestamp() AS at')).rows[0]!.at;
      return {
        totalPaise: summary.total,
        count: summary.count,
        merchants,
        recent: recent.map(row => ({
          id: row.id,
          vendorName: row.vendor_name,
          amountPaise: row.amount_paise,
          redeemedAt: row.redeemed_at.toISOString(),
        })),
        updatedAt: updatedAt.toISOString(),
      };
    });
    res.json(data);
  });

  router.get('/admin/attendance', authenticate, allow('admin'), async (_req, res) => {
    const u = principal(res);
    const data = await transaction(pool, async db => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const summary = (
        await db.query<{ guests: number; attendees: number; total: number }>(
          `SELECT count(*) FILTER (WHERE p.guest_id IS NOT NULL)::int AS guests,
                  count(*) FILTER (WHERE p.attendee_id IS NOT NULL)::int AS attendees,
                  count(*)::int AS total
           FROM checkins c
           JOIN entry_passes p ON p.id = c.pass_id
           WHERE c.fest_id = $1`,
          [u.festId],
        )
      ).rows[0]!;
      const showCheckins = (
        await db.query<{ total: number }>(
          `SELECT count(*)::int AS total
           FROM event_passes
           WHERE fest_id = $1 AND checked_at IS NOT NULL`,
          [u.festId],
        )
      ).rows[0]!.total;
      const recent = (
        await db.query<{
          id: string;
          kind: 'guest' | 'attendee';
          holder_name: string;
          checked_at: Date;
        }>(
          `SELECT c.pass_id::text AS id,
                  CASE WHEN p.guest_id IS NOT NULL THEN 'guest' ELSE 'attendee' END AS kind,
                  COALESCE(g.alias, u2.display_name, 'Pass holder') AS holder_name,
                  c.checked_at
           FROM checkins c
           JOIN entry_passes p ON p.id = c.pass_id
           LEFT JOIN guests g ON g.id = p.guest_id
           LEFT JOIN users u2 ON u2.id = p.attendee_id
           WHERE c.fest_id = $1
           ORDER BY c.checked_at DESC
           LIMIT 30`,
          [u.festId],
        )
      ).rows;
      const updatedAt = (await db.query<{ at: Date }>('SELECT transaction_timestamp() AS at')).rows[0]!.at;
      return {
        guests: summary.guests,
        attendees: summary.attendees,
        total: summary.total,
        showCheckins,
        recent: recent.map(row => ({
          id: row.id,
          kind: row.kind,
          holderName: row.holder_name,
          checkedAt: row.checked_at.toISOString(),
        })),
        updatedAt: updatedAt.toISOString(),
      };
    });
    res.json(data);
  });

  router.get('/admin/audit', authenticate, allow('admin'), async (_req, res) => {
    const u = principal(res);
    const result = await pool.query<{
      id: string;
      action: string;
      entity_type: string;
      entity_id: string | null;
      actor_name: string | null;
      occurred_at: Date;
    }>(
      `SELECT a.id::text AS id,
              a.action,
              a.entity_type,
              a.entity_id::text AS entity_id,
              u.display_name AS actor_name,
              a.occurred_at
       FROM audit_events a
       LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.fest_id = $1
       ORDER BY a.occurred_at DESC, a.id DESC
       LIMIT 100`,
      [u.festId],
    );
    res.json({
      items: result.rows.map(row => ({
        id: row.id,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        actorName: row.actor_name ?? 'System',
        occurredAt: row.occurred_at.toISOString(),
      })),
    });
  });

  return router;
}
