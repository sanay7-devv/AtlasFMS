import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, forbidden, parse, principal } from '../../shared/http.ts';
import type { Role } from '../../shared/security.ts';

export const ANNOUNCEMENT_ROLES = ['attendee', 'outsider', 'vendor', 'gate'] as const;
export type AnnouncementRole = (typeof ANNOUNCEMENT_ROLES)[number];

export const ANNOUNCEMENT_TONES = ['info', 'highlight', 'warning'] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];

export const ANNOUNCEMENT_PAGES = [
  'home',
  'events',
  'wallet',
  'pass',
  'scan',
  'sales',
  'gate',
  'proshow',
  'comedy',
  'attendance',
] as const;
export type AnnouncementPage = (typeof ANNOUNCEMENT_PAGES)[number];

const roleSchema = z.enum(ANNOUNCEMENT_ROLES);
const toneSchema = z.enum(ANNOUNCEMENT_TONES);
const pageSchema = z.enum(ANNOUNCEMENT_PAGES).nullable().optional();

const normalizedText = (min: number, max: number, label: string) =>
  z
    .string()
    .transform(v => v.trim().replace(/\s+/g, ' '))
    .refine(v => v.length >= min, `${label} must be at least ${min} characters.`)
    .refine(v => v.length <= max, `Keep the ${label.toLowerCase()} under ${max} characters.`);

const bodyText = z
  .string()
  .transform(v => v.trim())
  .refine(v => v.length >= 12, 'Add a line or two of detail (at least 12 characters).')
  .refine(v => v.length <= 200, 'Keep the message under 200 characters.');

const targetRolesSchema = z
  .array(roleSchema)
  .transform(list => Array.from(new Set(list)))
  .refine(list => list.length >= 1, 'Select at least one audience.');

export const createAnnouncementInput = z
  .object({
    tag: normalizedText(2, 16, 'Tag'),
    title: normalizedText(5, 70, 'Headline'),
    body: bodyText,
    tone: toneSchema.default('info'),
    targetRoles: targetRolesSchema.default([...ANNOUNCEMENT_ROLES]),
    targetPage: pageSchema,
    pinned: z.boolean().default(false),
    published: z.boolean().default(true),
  })
  .strict();

export const updateAnnouncementInput = z
  .object({
    tag: normalizedText(2, 16, 'Tag').optional(),
    title: normalizedText(5, 70, 'Headline').optional(),
    body: bodyText.optional(),
    tone: toneSchema.optional(),
    targetRoles: targetRolesSchema.optional(),
    targetPage: pageSchema,
    pinned: z.boolean().optional(),
    published: z.boolean().optional(),
  })
  .strict()
  .refine(data => Object.values(data).some(v => v !== undefined), 'Provide at least one field to update.');

const uuidParam = z.string().uuid();

export type AnnouncementRecord = {
  id: string;
  tag: string;
  title: string;
  body: string;
  tone: AnnouncementTone;
  targetRoles: AnnouncementRole[];
  targetPage: AnnouncementPage | null;
  pinned: boolean;
  published: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  authorName: string | null;
};

type DbRow = {
  id: string;
  tag: string;
  title: string;
  body: string;
  tone: AnnouncementTone;
  target_roles: AnnouncementRole[];
  target_page: AnnouncementPage | null;
  pinned: boolean;
  published: boolean;
  published_at: Date | null;
  created_at: Date;
  updated_at: Date;
  author_name: string | null;
};

const toRecord = (row: DbRow): AnnouncementRecord => ({
  id: row.id,
  tag: row.tag,
  title: row.title,
  body: row.body,
  tone: row.tone,
  targetRoles: row.target_roles,
  targetPage: row.target_page,
  pinned: row.pinned,
  published: row.published,
  publishedAt: row.published_at ? row.published_at.toISOString() : null,
  createdAt: row.created_at.toISOString(),
  updatedAt: row.updated_at.toISOString(),
  authorName: row.author_name,
});

const selectColumns = `
  a.id,
  a.tag,
  a.title,
  a.body,
  a.tone,
  a.target_roles,
  a.target_page,
  a.pinned,
  a.published,
  a.published_at,
  a.created_at,
  a.updated_at,
  u.display_name AS author_name
`;

async function listAdminAnnouncements(db: pg.Pool | pg.PoolClient, festId: string): Promise<AnnouncementRecord[]> {
  const result = await db.query<DbRow>(
    `SELECT ${selectColumns}
     FROM announcements a
     LEFT JOIN users u ON u.id = a.author_id
     WHERE a.fest_id = $1
     ORDER BY a.pinned DESC, COALESCE(a.published_at, a.updated_at) DESC, a.created_at DESC`,
    [festId],
  );
  return result.rows.map(toRecord);
}

export function announcementRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
) {
  const router = Router();

  router.get('/announcements', authenticate, allow('attendee', 'outsider', 'vendor', 'gate', 'admin'), async (_req, res) => {
    const u = principal(res);
    const result =
      u.role === 'admin'
        ? await pool.query<DbRow>(
            `SELECT ${selectColumns}
             FROM announcements a
             LEFT JOIN users u ON u.id = a.author_id
             WHERE a.fest_id = $1 AND a.published = true
             ORDER BY a.pinned DESC, COALESCE(a.published_at, a.updated_at) DESC, a.created_at DESC
             LIMIT 100`,
            [u.festId],
          )
        : await pool.query<DbRow>(
            `SELECT ${selectColumns}
             FROM announcements a
             LEFT JOIN users u ON u.id = a.author_id
             WHERE a.fest_id = $1 AND a.published = true AND $2 = ANY(a.target_roles)
             ORDER BY a.pinned DESC, COALESCE(a.published_at, a.updated_at) DESC, a.created_at DESC
             LIMIT 100`,
            [u.festId, u.role],
          );
    res.json({ announcements: result.rows.map(toRecord) });
  });

  router.get('/admin/announcements', authenticate, allow('admin'), async (_req, res) => {
    const u = principal(res);
    const announcements = await listAdminAnnouncements(pool, u.festId);
    res.json({ announcements });
  });

  router.post('/admin/announcements', authenticate, allow('admin'), async (req, res) => {
    const u = principal(res);
    const input = parse(createAnnouncementInput, req.body);
    const id = randomUUID();
    const announcements = await transaction(pool, async db => {
      await db.query(
        `INSERT INTO announcements (
           id, fest_id, author_id, tag, title, body, tone, target_roles, target_page, pinned, published, published_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8::text[], $9, $10, $11,
           CASE WHEN $11 THEN now() ELSE NULL END
         )`,
        [
          id,
          u.festId,
          u.id,
          input.tag,
          input.title,
          input.body,
          input.tone,
          input.targetRoles,
          input.targetPage ?? null,
          input.pinned,
          input.published,
        ],
      );
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'announcement_created', 'announcement', $3)`,
        [u.festId, u.id, id],
      );
      return listAdminAnnouncements(db, u.festId);
    });
    res.status(201).json({ id, announcements });
  });

  router.patch('/admin/announcements/:id', authenticate, allow('admin'), async (req, res) => {
    const u = principal(res);
    const id = parse(uuidParam, req.params.id);
    const input = parse(updateAnnouncementInput, req.body);

    const announcements = await transaction(pool, async db => {
      const existing = await db.query<{ published: boolean; pinned: boolean }>(
        'SELECT published, pinned FROM announcements WHERE id = $1 AND fest_id = $2 FOR UPDATE',
        [id, u.festId],
      );
      const current = existing.rows[0];
      if (!current) throw new ApiError(404, 'NOT_FOUND', 'Announcement not found.');

      const nextPublished = input.published ?? current.published;
      const sets: string[] = ['updated_at = now()'];
      const values: unknown[] = [];

      const push = (column: string, value: unknown, cast = '') => {
        values.push(value);
        sets.push(`${column} = $${values.length}${cast}`);
      };

      if (input.tag !== undefined) push('tag', input.tag);
      if (input.title !== undefined) push('title', input.title);
      if (input.body !== undefined) push('body', input.body);
      if (input.tone !== undefined) push('tone', input.tone);
      if (input.targetRoles !== undefined) push('target_roles', input.targetRoles, '::text[]');
      if (input.targetPage !== undefined) push('target_page', input.targetPage);
      if (input.pinned !== undefined) push('pinned', input.pinned);
      if (input.published !== undefined) {
        push('published', input.published);
        if (input.published && !current.published) {
          sets.push('published_at = now()');
        }
      }

      values.push(id, u.festId);
      await db.query(
        `UPDATE announcements SET ${sets.join(', ')} WHERE id = $${values.length - 1} AND fest_id = $${values.length}`,
        values,
      );

      let action = 'announcement_updated';
      if (input.published !== undefined && input.published !== current.published && Object.keys(input).length === 1) {
        action = nextPublished ? 'announcement_published' : 'announcement_hidden';
      } else if (input.pinned !== undefined && input.pinned !== current.pinned && Object.keys(input).length === 1) {
        action = input.pinned ? 'announcement_pinned' : 'announcement_unpinned';
      }

      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, $3, 'announcement', $4)`,
        [u.festId, u.id, action, id],
      );
      return listAdminAnnouncements(db, u.festId);
    });
    res.json({ announcements });
  });

  router.delete('/admin/announcements/:id', authenticate, allow('admin'), async (req, res) => {
    const u = principal(res);
    const id = parse(uuidParam, req.params.id);
    const announcements = await transaction(pool, async db => {
      const deleted = await db.query<{ id: string }>(
        'DELETE FROM announcements WHERE id = $1 AND fest_id = $2 RETURNING id',
        [id, u.festId],
      );
      if (!deleted.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Announcement not found.');
      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'announcement_deleted', 'announcement', $3)`,
        [u.festId, u.id, id],
      );
      return listAdminAnnouncements(db, u.festId);
    });
    res.json({ announcements });
  });

  // Safety net if an organiser or unexpected role somehow slips past allow()
  router.use('/announcements', (_req, _res, next) => next(forbidden()));

  return router;
}
