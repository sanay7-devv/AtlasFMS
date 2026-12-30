import { Router, type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, parse, principal } from '../../shared/http.ts';
import {
  hashPassword,
  passwordPolicyError,
  validateAvatarDataUrl,
  verifyPassword,
} from '../../shared/security.ts';

type Middleware = (req: Request, res: Response, next: NextFunction) => void | Promise<void>;

const uuid = z.string().uuid();
const profileInput = z.object({
  displayName: z.string().trim().min(1, 'Display name is required.').max(80, 'Display name must be 80 characters or fewer.'),
  bio: z.string().trim().max(160, 'Bio must be 160 characters or fewer.').nullable().optional(),
}).strict();

const avatarInput = z.object({
  avatarDataUrl: z.string().nullable(),
}).strict();

const changePasswordInput = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128),
  newPassword: z.string().min(1, 'Enter a new password.').max(128),
  confirmPassword: z.string().min(1, 'Confirm your new password.').max(128),
  signOutOthers: z.boolean().optional(),
}).strict();

const passwordLimiter = rateLimit({
  limit: 12,
  windowMs: 15 * 60_000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT', message: 'Too many password change attempts. Try again later.' } },
});

const ACTION_TITLES: Record<string, string> = {
  register: 'Account created',
  login: 'Signed in',
  logout: 'Signed out',
  logout_all: 'Signed out of all active sessions',
  session_revoked: 'Revoked an active session',
  sessions_revoked_others: 'Signed out of other active sessions',
  password_changed: 'Password updated',
  profile_updated: 'Profile details updated',
  avatar_updated: 'Profile picture updated',
  avatar_removed: 'Profile picture removed',
  topup: 'Mock wallet top-up',
  coupon_issued: 'Coupon issued',
  coupon_redeemed: 'Coupon redeemed',
  booking_created: 'Venue booking requested',
  booking_requested: 'Venue booking requested',
  booking_approved: 'Venue booking approved',
  booking_rejected: 'Venue booking rejected',
  booking_cancelled: 'Venue booking cancelled',
  fund_requested: 'Fund request submitted',
  fund_approved: 'Fund request approved',
  fund_rejected: 'Fund request rejected',
  fund_disbursed: 'Funds marked disbursed',
  bill_submitted: 'Reimbursement bill submitted',
  bill_approved: 'Reimbursement bill approved',
  bill_rejected: 'Reimbursement bill rejected',
  bill_reimbursed: 'Bill marked reimbursed',
  guest_created: 'Guest profile added',
  entry_checked_in: 'Entry pass verified',
  fest_closed: 'Fest window updated',
  entry_paused: 'Gate entry control updated',
  event_created: 'Event created',
  event_approved: 'Event approved',
  event_rejected: 'Event rejected',
  event_registered: 'Event registration',
  event_pass_purchased: 'Show pass purchased',
  event_pass_checked_in: 'Event pass verified',
};

const ACCOUNT_ACTIONS = new Set([
  'register',
  'login',
  'logout',
  'logout_all',
  'session_revoked',
  'sessions_revoked_others',
  'password_changed',
  'profile_updated',
  'avatar_updated',
  'avatar_removed',
]);

function humanizeAction(action: string): string {
  if (ACTION_TITLES[action]) return ACTION_TITLES[action]!;
  const clean = action.replace(/_/g, ' ').trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'Account activity';
}

type UnifiedHistoryItem = {
  id: string;
  action: string;
  category: 'account' | 'transaction' | 'event' | 'activity';
  title: string;
  detail: string | null;
  amountPaise: number | null;
  occurredAt: string;
};

export function settingsRoutes(
  pool: pg.Pool,
  authenticate: Middleware,
  clearSessionCookie: (res: Response) => void,
) {
  const router = Router();

  router.post('/settings/profile', authenticate, async (req, res) => {
    const user = principal(res);
    const input = parse(profileInput, req.body);
    const bio = input.bio && input.bio.length > 0 ? input.bio : null;

    const updated = await transaction(pool, async client => {
      const result = await client.query<{
        id: string;
        displayName: string;
        email: string;
        bio: string | null;
        avatarDataUrl: string | null;
      }>(
        `UPDATE users
         SET display_name=$1, bio=$2, updated_at=now()
         WHERE id=$3 AND disabled_at IS NULL
         RETURNING id, display_name AS "displayName", email, bio, avatar_data_url AS "avatarDataUrl"`,
        [input.displayName, bio, user.id],
      );
      if (!result.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Account not found.');
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'profile_updated', 'user', $2)`,
        [user.festId, user.id],
      );
      return result.rows[0];
    });

    res.json({
      user: {
        ...user,
        displayName: updated.displayName,
        bio: updated.bio,
        avatarDataUrl: updated.avatarDataUrl,
      },
    });
  });

  router.post('/settings/avatar', authenticate, async (req, res) => {
    const user = principal(res);
    const input = parse(avatarInput, req.body);

    if (input.avatarDataUrl !== null) {
      const check = validateAvatarDataUrl(input.avatarDataUrl);
      if (!check.ok) throw new ApiError(400, 'INVALID_AVATAR', check.message);
    }

    const action = input.avatarDataUrl === null ? 'avatar_removed' : 'avatar_updated';
    const updated = await transaction(pool, async client => {
      const result = await client.query<{
        avatarDataUrl: string | null;
      }>(
        `UPDATE users
         SET avatar_data_url=$1, updated_at=now()
         WHERE id=$2 AND disabled_at IS NULL
         RETURNING avatar_data_url AS "avatarDataUrl"`,
        [input.avatarDataUrl, user.id],
      );
      if (!result.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Account not found.');
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, $3, 'user', $2)`,
        [user.festId, user.id, action],
      );
      return result.rows[0];
    });

    res.json({
      user: {
        ...user,
        avatarDataUrl: updated.avatarDataUrl,
      },
    });
  });

  router.post('/settings/password', authenticate, passwordLimiter, async (req, res) => {
    const user = principal(res);
    const currentHash = res.locals.sessionTokenHash as string;
    const input = parse(changePasswordInput, req.body);
    const signOutOthers = input.signOutOthers ?? true;

    if (input.newPassword !== input.confirmPassword) {
      throw new ApiError(400, 'PASSWORD_MISMATCH', 'New password and confirmation do not match.');
    }
    const policyIssue = passwordPolicyError(input.newPassword);
    if (policyIssue) {
      throw new ApiError(400, 'WEAK_PASSWORD', policyIssue);
    }

    const identity = await pool.query<{ password_hash: string }>(
      `SELECT password_hash FROM identities WHERE user_id=$1 AND provider='password'`,
      [user.id],
    );
    const row = identity.rows[0];
    if (!row) {
      throw new ApiError(400, 'NO_PASSWORD_IDENTITY', 'This account does not have a local password to change.');
    }

    const valid = await verifyPassword(input.currentPassword, row.password_hash);
    if (!valid) {
      throw new ApiError(400, 'WRONG_CURRENT_PASSWORD', 'Current password is incorrect.');
    }
    if (input.newPassword === input.currentPassword) {
      throw new ApiError(400, 'SAME_PASSWORD', 'Choose a new password that differs from your current password.');
    }

    const nextHash = await hashPassword(input.newPassword);
    const revokedOthers = await transaction(pool, async client => {
      await client.query(
        `UPDATE identities SET password_hash=$1 WHERE user_id=$2 AND provider='password'`,
        [nextHash, user.id],
      );
      await client.query(`UPDATE users SET updated_at=now() WHERE id=$1`, [user.id]);
      let revoked = 0;
      if (signOutOthers) {
        const del = await client.query(
          `DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2`,
          [user.id, currentHash],
        );
        revoked = del.rowCount ?? 0;
      }
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'password_changed', 'user', $2)`,
        [user.festId, user.id],
      );
      if (revoked > 0) {
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'sessions_revoked_others', 'session', $2)`,
          [user.festId, user.id],
        );
      }
      return revoked;
    });

    res.json({ ok: true, revokedOthers });
  });

  router.get('/settings/sessions', authenticate, async (_req, res) => {
    const user = principal(res);
    const currentHash = res.locals.sessionTokenHash as string;
    const result = await pool.query<{
      id: string;
      deviceLabel: string;
      createdAt: string;
      lastSeenAt: string;
      expiresAt: string;
      isCurrent: boolean;
    }>(
      `SELECT id,
              device_label AS "deviceLabel",
              created_at AS "createdAt",
              last_seen_at AS "lastSeenAt",
              expires_at AS "expiresAt",
              (token_hash = $2) AS "isCurrent"
       FROM sessions
       WHERE user_id=$1 AND expires_at > now()
       ORDER BY (token_hash = $2) DESC, last_seen_at DESC`,
      [user.id, currentHash],
    );
    res.json({ sessions: result.rows });
  });

  router.post('/settings/sessions/revoke-others', authenticate, async (_req, res) => {
    const user = principal(res);
    const currentHash = res.locals.sessionTokenHash as string;
    const revokedCount = await transaction(pool, async client => {
      const del = await client.query(
        `DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2`,
        [user.id, currentHash],
      );
      const count = del.rowCount ?? 0;
      if (count > 0) {
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'sessions_revoked_others', 'session', $2)`,
          [user.festId, user.id],
        );
      }
      return count;
    });
    res.json({ ok: true, revokedCount });
  });

  router.post('/settings/sessions/revoke-all', authenticate, async (_req, res) => {
    const user = principal(res);
    const revokedCount = await transaction(pool, async client => {
      const del = await client.query(`DELETE FROM sessions WHERE user_id=$1`, [user.id]);
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'logout_all', 'session', $2)`,
        [user.festId, user.id],
      );
      return del.rowCount ?? 0;
    });
    clearSessionCookie(res);
    res.json({ ok: true, revokedCount });
  });

  router.post('/settings/sessions/:id/revoke', authenticate, async (req, res) => {
    const user = principal(res);
    const sessionId = parse(uuid, req.params.id);
    const currentHash = res.locals.sessionTokenHash as string;

    const result = await transaction(pool, async client => {
      const del = await client.query<{ isCurrent: boolean }>(
        `DELETE FROM sessions
         WHERE id=$1 AND user_id=$2 AND expires_at > now()
         RETURNING (token_hash = $3) AS "isCurrent"`,
        [sessionId, user.id, currentHash],
      );
      if (!del.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Active session not found.');
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'session_revoked', 'session', $3)`,
        [user.festId, user.id, sessionId],
      );
      return del.rows[0];
    });

    if (result.isCurrent) clearSessionCookie(res);
    res.json({ ok: true, signedOutCurrent: result.isCurrent });
  });

  router.get('/settings/history', authenticate, async (_req, res) => {
    const user = principal(res);

    const [auditRes, walletRes, redemptionRes, passRes] = await Promise.all([
      pool.query<{
        id: string;
        action: string;
        entityType: string;
        occurredAt: Date;
      }>(
        `SELECT id::text, action, entity_type AS "entityType", occurred_at AS "occurredAt"
         FROM audit_events
         WHERE actor_id=$1 AND fest_id=$2
         ORDER BY occurred_at DESC
         LIMIT 80`,
        [user.id, user.festId],
      ),
      pool.query<{
        id: string;
        kind: string;
        amountPaise: number;
        balanceAfterPaise: number;
        vendorName: string | null;
        createdAt: Date;
      }>(
        `SELECT we.id::text,
                we.kind,
                we.amount_paise AS "amountPaise",
                we.balance_after_paise AS "balanceAfterPaise",
                v.name AS "vendorName",
                we.created_at AS "createdAt"
         FROM wallet_entries we
         LEFT JOIN coupons c ON c.id = we.coupon_id
         LEFT JOIN vendors v ON v.id = c.vendor_id
         WHERE we.user_id=$1 AND we.fest_id=$2
         ORDER BY we.created_at DESC
         LIMIT 50`,
        [user.id, user.festId],
      ),
      pool.query<{
        id: string;
        amountPaise: number;
        vendorName: string;
        redeemedAt: Date;
      }>(
        `SELECT r.coupon_id::text AS id,
                r.amount_paise AS "amountPaise",
                v.name AS "vendorName",
                r.redeemed_at AS "redeemedAt"
         FROM coupon_redemptions r
         JOIN vendors v ON v.id = r.vendor_id
         WHERE r.redeemed_by=$1 AND r.fest_id=$2
         ORDER BY r.redeemed_at DESC
         LIMIT 50`,
        [user.id, user.festId],
      ),
      pool.query<{
        id: string;
        title: string;
        category: string;
        feePaidPaise: number;
        checkedInAt: Date | null;
        createdAt: Date;
      }>(
        `SELECT p.id::text,
                e.title,
                e.category,
                p.fee_paid_paise AS "feePaidPaise",
                p.checked_at AS "checkedInAt",
                p.created_at AS "createdAt"
         FROM event_passes p
         JOIN fest_events e ON e.id = p.event_id
         WHERE p.user_id=$1 AND p.fest_id=$2
         ORDER BY p.created_at DESC
         LIMIT 50`,
        [user.id, user.festId],
      ),
    ]);

    const items: UnifiedHistoryItem[] = [];

    for (const row of auditRes.rows) {
      // Avoid duplicating wallet/redemption entries already rendered with full amounts below.
      if (row.action === 'topup' || row.action === 'coupon_issued' || row.action === 'coupon_redeemed') continue;
      const category = ACCOUNT_ACTIONS.has(row.action)
        ? 'account'
        : row.action.startsWith('event')
          ? 'event'
          : 'activity';
      items.push({
        id: `audit:${row.id}`,
        action: row.action,
        category,
        title: humanizeAction(row.action),
        detail: row.entityType ? `Area: ${row.entityType.replace(/_/g, ' ')}` : null,
        amountPaise: null,
        occurredAt: row.occurredAt.toISOString(),
      });
    }

    for (const row of walletRes.rows) {
      const isTopup = row.kind === 'topup';
      const rupeesAfter = (row.balanceAfterPaise / 100).toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      items.push({
        id: `wallet:${row.id}`,
        action: row.kind,
        category: 'transaction',
        title: isTopup
          ? 'Mock wallet top-up'
          : `Coupon issued${row.vendorName ? ` · ${row.vendorName}` : ''}`,
        detail: `Balance after: ₹${rupeesAfter}`,
        amountPaise: isTopup ? row.amountPaise : -row.amountPaise,
        occurredAt: row.createdAt.toISOString(),
      });
    }

    for (const row of redemptionRes.rows) {
      items.push({
        id: `redemption:${row.id}`,
        action: 'coupon_redeemed',
        category: 'transaction',
        title: `Coupon redeemed · ${row.vendorName}`,
        detail: 'Settled at vendor desk',
        amountPaise: row.amountPaise,
        occurredAt: row.redeemedAt.toISOString(),
      });
    }

    for (const row of passRes.rows) {
      const statusText = row.checkedInAt ? 'Checked in' : 'Pass active';
      const isPaid = row.feePaidPaise > 0;
      items.push({
        id: `pass:${row.id}`,
        action: isPaid ? 'event_pass_purchased' : 'event_registered',
        category: isPaid ? 'transaction' : 'event',
        title: `${isPaid ? 'Pass purchased' : 'Registered'} · ${row.title}`,
        detail: `${row.category.replace(/_/g, ' ')} · ${statusText}`,
        amountPaise: isPaid ? -row.feePaidPaise : null,
        occurredAt: row.createdAt.toISOString(),
      });
    }

    items.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());
    res.json({ items: items.slice(0, 100) });
  });

  return router;
}
