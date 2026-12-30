import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, parse, principal } from '../../shared/http.ts';
import {
  BITS_GOOGLE_DOMAIN,
  deriveDisplayNameFromGoogle,
  hashGoogleEmail,
  isValidGoogleEmail,
  isVerifiedBitsHyderabadEmail,
  maskGoogleEmail,
  normalizeGoogleEmail,
  syntheticEmailForGoogle,
  type Role,
} from '../../shared/security.ts';

type Middleware = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;
export type GoogleAllowlistRole = 'attendee' | 'outsider' | 'organiser' | 'vendor';

const uuid = z.string().uuid();
const allowlistInput = z.object({
  email: z.string().trim().toLowerCase().refine(isValidGoogleEmail, 'Enter a valid email address.'),
  label: z.string().trim().max(80, 'Label must be 80 characters or fewer.').nullable().optional(),
  role: z.enum(['attendee', 'outsider', 'organiser', 'vendor']),
  clubId: uuid.nullable().optional(),
  vendorId: uuid.nullable().optional(),
  isBlocked: z.boolean().optional(),
}).strict();

const toggleBlockInput = z.object({
  isBlocked: z.boolean(),
}).strict();

export type GoogleClaims = {
  sub: string;
  email: string;
  emailVerified: boolean;
  hd?: string;
  name?: string;
};

export type GoogleProvisionResult =
  | { ok: true; userId: string; festId: string; role: Role; created: boolean }
  | { ok: false; reason: 'denied' | 'disabled' };

/**
 * Resolves workspace access against the live PostgreSQL google_allowlist table and
 * the verified BITS Hyderabad domain rule, then finds or creates a dedicated user
 * keyed by Google's immutable `sub` claim inside the same fest workspace.
 * Never links to password accounts by email and never logs raw emails or subjects.
 */
export async function resolveAndProvisionGoogleUser(
  pool: pg.Pool,
  festId: string,
  claims: GoogleClaims,
  legacySubject?: string | null,
): Promise<GoogleProvisionResult> {
  if (!claims.sub || !claims.emailVerified || !claims.email) {
    return { ok: false, reason: 'denied' };
  }
  const normalizedEmail = normalizeGoogleEmail(claims.email);
  if (!isValidGoogleEmail(normalizedEmail)) {
    return { ok: false, reason: 'denied' };
  }

  // Optional legacy single-subject mode when GOOGLE_TEST_SUBJECT is explicitly set.
  if (legacySubject) {
    if (claims.sub !== legacySubject) return { ok: false, reason: 'denied' };
    const existing = await pool.query<{ id: string; fest_id: string; role: Role }>(
      `SELECT u.id, m.fest_id, m.role
       FROM identities i
       JOIN users u ON u.id = i.user_id
       JOIN role_memberships m ON m.user_id = u.id
       WHERE i.provider = 'google' AND i.subject = $1 AND u.disabled_at IS NULL AND m.role = 'attendee'`,
      [claims.sub],
    );
    if (!existing.rows[0]) return { ok: false, reason: 'denied' };
    return { ok: true, userId: existing.rows[0].id, festId: existing.rows[0].fest_id, role: existing.rows[0].role, created: false };
  }

  const emailHash = hashGoogleEmail(normalizedEmail);
  const bitsVerified = isVerifiedBitsHyderabadEmail(normalizedEmail, claims.hd, claims.emailVerified);

  return transaction(pool, async db => {
    const entry = (
      await db.query<{
        role: GoogleAllowlistRole;
        club_id: string | null;
        vendor_id: string | null;
        is_blocked: boolean;
      }>(
        `SELECT role, club_id, vendor_id, is_blocked
         FROM google_allowlist
         WHERE fest_id = $1 AND email_hash = $2`,
        [festId, emailHash],
      )
    ).rows[0];

    let resolved: { role: GoogleAllowlistRole; clubId: string | null; vendorId: string | null } | null = null;
    if (entry) {
      if (entry.is_blocked) return { ok: false, reason: 'denied' };
      resolved = {
        role: entry.role,
        clubId: entry.role === 'organiser' ? entry.club_id : null,
        vendorId: entry.role === 'vendor' ? entry.vendor_id : null,
      };
    } else if (bitsVerified) {
      resolved = { role: 'attendee', clubId: null, vendorId: null };
    } else {
      return { ok: false, reason: 'denied' };
    }

    const existing = (
      await db.query<{
        id: string;
        fest_id: string;
        role: Role;
        club_id: string | null;
        vendor_id: string | null;
        disabled_at: Date | null;
      }>(
        `SELECT u.id, m.fest_id, m.role, m.club_id, m.vendor_id, u.disabled_at
         FROM identities i
         JOIN users u ON u.id = i.user_id
         JOIN role_memberships m ON m.user_id = u.id
         WHERE i.provider = 'google' AND i.subject = $1
         FOR UPDATE OF m`,
        [claims.sub],
      )
    ).rows[0];

    if (existing) {
      if (existing.disabled_at) return { ok: false, reason: 'disabled' };
      // Privileged password-controlled roles are never overwritten via Google sign-in.
      if (existing.role === 'admin' || existing.role === 'gate') {
        return { ok: false, reason: 'denied' };
      }
      if (
        existing.fest_id === festId &&
        (existing.role !== resolved.role ||
          existing.club_id !== resolved.clubId ||
          existing.vendor_id !== resolved.vendorId)
      ) {
        await db.query(
          `UPDATE role_memberships
           SET role = $1, club_id = $2, vendor_id = $3
           WHERE user_id = $4 AND fest_id = $5`,
          [resolved.role, resolved.clubId, resolved.vendorId, existing.id, festId],
        );
        await db.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'google_role_updated', 'user', $2)`,
          [festId, existing.id],
        );
      }
      return { ok: true, userId: existing.id, festId: existing.fest_id, role: resolved.role, created: false };
    }

    const userId = randomUUID();
    const displayName = deriveDisplayNameFromGoogle(claims.name, normalizedEmail);
    const syntheticEmail = syntheticEmailForGoogle(claims.sub, normalizedEmail);

    // Serialize concurrent first-time callbacks for the same Google subject without aborting the outer tx.
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['google:' + claims.sub]);

    const raceWinner = (
      await db.query<{ id: string; fest_id: string; role: Role; disabled_at: Date | null }>(
        `SELECT u.id, m.fest_id, m.role, u.disabled_at
         FROM identities i
         JOIN users u ON u.id = i.user_id
         JOIN role_memberships m ON m.user_id = u.id
         WHERE i.provider = 'google' AND i.subject = $1`,
        [claims.sub],
      )
    ).rows[0];
    if (raceWinner) {
      if (raceWinner.disabled_at) return { ok: false, reason: 'disabled' };
      return { ok: true, userId: raceWinner.id, festId: raceWinner.fest_id, role: raceWinner.role, created: false };
    }

    await db.query(
      'INSERT INTO users(id, email, display_name) VALUES ($1, $2, $3)',
      [userId, syntheticEmail, displayName],
    );
    await db.query(
      "INSERT INTO identities(user_id, provider, subject, password_hash) VALUES ($1, 'google', $2, NULL)",
      [userId, claims.sub],
    );
    await db.query(
      'INSERT INTO role_memberships(user_id, fest_id, role, club_id, vendor_id) VALUES ($1, $2, $3, $4, $5)',
      [userId, festId, resolved.role, resolved.clubId, resolved.vendorId],
    );
    await db.query(
      "INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id) VALUES ($1, $2, 'register', 'user', $2)",
      [festId, userId],
    );

    return { ok: true, userId, festId, role: resolved.role, created: true };
  });
}

export function googleAllowlistRoutes(
  pool: pg.Pool,
  authenticate: Middleware,
  allow: (...roles: Role[]) => Middleware,
) {
  const router = Router();

  router.get('/admin/google-allowlist', authenticate, allow('admin'), async (_req, res) => {
    const user = principal(res);
    const [itemsResult, clubsResult, vendorsResult] = await Promise.all([
      pool.query<{
        id: string;
        emailHint: string;
        label: string | null;
        role: GoogleAllowlistRole;
        clubId: string | null;
        clubName: string | null;
        vendorId: string | null;
        vendorName: string | null;
        isBlocked: boolean;
        createdAt: Date;
        updatedAt: Date;
      }>(
        `SELECT g.id,
                g.email_hint AS "emailHint",
                g.label,
                g.role,
                g.club_id AS "clubId",
                c.name AS "clubName",
                g.vendor_id AS "vendorId",
                v.name AS "vendorName",
                g.is_blocked AS "isBlocked",
                g.created_at AS "createdAt",
                g.updated_at AS "updatedAt"
         FROM google_allowlist g
         LEFT JOIN clubs c ON c.id = g.club_id AND c.fest_id = g.fest_id
         LEFT JOIN vendors v ON v.id = g.vendor_id AND v.fest_id = g.fest_id
         WHERE g.fest_id = $1
         ORDER BY g.is_blocked ASC, g.role ASC, g.updated_at DESC`,
        [user.festId],
      ),
      pool.query<{ id: string; name: string }>(
        'SELECT id, name FROM clubs WHERE fest_id = $1 ORDER BY name',
        [user.festId],
      ),
      pool.query<{ id: string; name: string }>(
        'SELECT id, name FROM vendors WHERE fest_id = $1 ORDER BY name',
        [user.festId],
      ),
    ]);

    res.json({
      bitsDomain: BITS_GOOGLE_DOMAIN,
      clubs: clubsResult.rows,
      vendors: vendorsResult.rows,
      items: itemsResult.rows.map(row => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
    });
  });

  router.post('/admin/google-allowlist', authenticate, allow('admin'), async (req, res) => {
    const user = principal(res);
    const input = parse(allowlistInput, req.body);
    const clubId = input.role === 'organiser' ? (input.clubId ?? null) : null;
    const vendorId = input.role === 'vendor' ? (input.vendorId ?? null) : null;
    if (input.role === 'organiser' && !clubId) {
      throw new ApiError(400, 'CLUB_REQUIRED', 'Select a club for club organiser access.');
    }
    if (input.role === 'vendor' && !vendorId) {
      throw new ApiError(400, 'VENDOR_REQUIRED', 'Select a vendor stall for vendor access.');
    }
    const label = input.label && input.label.length > 0 ? input.label : null;
    const emailHash = hashGoogleEmail(input.email);
    const emailHint = maskGoogleEmail(input.email);
    const isBlocked = Boolean(input.isBlocked);

    const saved = await transaction(pool, async db => {
      if (clubId) {
        const club = await db.query('SELECT 1 FROM clubs WHERE id = $1 AND fest_id = $2', [clubId, user.festId]);
        if (!club.rows[0]) throw new ApiError(400, 'INVALID_CLUB', 'Selected club does not belong to this fest.');
      }
      if (vendorId) {
        const vendor = await db.query('SELECT 1 FROM vendors WHERE id = $1 AND fest_id = $2', [vendorId, user.festId]);
        if (!vendor.rows[0]) throw new ApiError(400, 'INVALID_VENDOR', 'Selected vendor does not belong to this fest.');
      }

      const row = (
        await db.query<{
          id: string;
          emailHint: string;
          label: string | null;
          role: GoogleAllowlistRole;
          clubId: string | null;
          vendorId: string | null;
          isBlocked: boolean;
          createdAt: Date;
          updatedAt: Date;
        }>(
          `INSERT INTO google_allowlist (
             fest_id, email_hash, email_hint, label, role, club_id, vendor_id, is_blocked, created_by
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (fest_id, email_hash) DO UPDATE SET
             email_hint = EXCLUDED.email_hint,
             label = EXCLUDED.label,
             role = EXCLUDED.role,
             club_id = EXCLUDED.club_id,
             vendor_id = EXCLUDED.vendor_id,
             is_blocked = EXCLUDED.is_blocked,
             updated_at = now()
           RETURNING id,
                     email_hint AS "emailHint",
                     label,
                     role,
                     club_id AS "clubId",
                     vendor_id AS "vendorId",
                     is_blocked AS "isBlocked",
                     created_at AS "createdAt",
                     updated_at AS "updatedAt"`,
          [user.festId, emailHash, emailHint, label, input.role, clubId, vendorId, isBlocked, user.id],
        )
      ).rows[0]!;

      await db.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'google_allowlist_saved', 'google_allowlist', $3)`,
        [user.festId, user.id, row.id],
      );
      return row;
    });

    res.status(201).json({
      item: {
        ...saved,
        createdAt: saved.createdAt.toISOString(),
        updatedAt: saved.updatedAt.toISOString(),
      },
    });
  });

  router.post('/admin/google-allowlist/:id/block', authenticate, allow('admin'), async (req, res) => {
    const user = principal(res);
    const id = parse(uuid, req.params.id);
    const input = parse(toggleBlockInput, req.body);

    const updated = await transaction(pool, async db => {
      const row = (
        await db.query<{ id: string; isBlocked: boolean; updatedAt: Date }>(
          `UPDATE google_allowlist
           SET is_blocked = $1, updated_at = now()
           WHERE id = $2 AND fest_id = $3
           RETURNING id, is_blocked AS "isBlocked", updated_at AS "updatedAt"`,
          [input.isBlocked, id, user.festId],
        )
      ).rows[0];
      if (!row) throw new ApiError(404, 'NOT_FOUND', 'Allowlist entry not found.');
      await db.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, $3, 'google_allowlist', $4)`,
        [user.festId, user.id, input.isBlocked ? 'google_allowlist_blocked' : 'google_allowlist_unblocked', row.id],
      );
      return row;
    });

    res.json({
      item: {
        id: updated.id,
        isBlocked: updated.isBlocked,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  });

  router.delete('/admin/google-allowlist/:id', authenticate, allow('admin'), async (req, res) => {
    const user = principal(res);
    const id = parse(uuid, req.params.id);

    await transaction(pool, async db => {
      const deleted = await db.query(
        'DELETE FROM google_allowlist WHERE id = $1 AND fest_id = $2 RETURNING id',
        [id, user.festId],
      );
      if (!deleted.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Allowlist entry not found.');
      await db.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'google_allowlist_removed', 'google_allowlist', $3)`,
        [user.festId, user.id, id],
      );
    });

    res.json({ ok: true });
  });

  return router;
}
