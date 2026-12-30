import { Router, type RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, forbidden, parse, principal } from '../../shared/http.ts';
import type { Role } from '../../shared/security.ts';

export const VENDOR_OUTLET_CATEGORIES = [
  'Snacks & tea',
  'Street food',
  'Desserts',
  'Cold drinks',
  'Merchandise',
  'Other',
] as const;

export const VENDOR_NEAREST_GATES = ['Main Gate', 'Gate 1', 'Gate 2', 'Gate 3'] as const;

export const VENDOR_ITEM_CATEGORIES = [
  'hot-drinks',
  'cold-drinks',
  'snacks',
  'meals',
  'sweets',
  'merch',
  'other',
] as const;

const uuid = z.string().uuid();
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

function timeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return h! * 60 + m!;
}

const nullableTrimmed = (max: number) =>
  z.union([z.string().trim().max(max), z.null()]).optional().transform(v => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return v;
  });

export const vendorProfilePatchSchema = z.object({
  name: z.string().trim().min(2, 'Outlet name must be at least 2 characters.').max(60, 'Keep the outlet name under 60 characters.').optional(),
  category: z.enum(VENDOR_OUTLET_CATEGORIES).optional(),
  zone: nullableTrimmed(80),
  nearestGate: z.union([z.enum(VENDOR_NEAREST_GATES), z.literal(''), z.null()]).optional().transform(v => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return v;
  }),
  contactPhone: z.union([z.string().trim(), z.null()]).optional().transform(v => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return v;
  }).refine(
    v => v === undefined || v === null || /^\d{10}$/.test(v),
    'Enter a 10-digit demo mobile number or leave it blank.',
  ),
  openTime: z.union([z.string().trim(), z.null()]).optional().transform(v => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return v;
  }).refine(
    v => v === undefined || v === null || timeRegex.test(v),
    'Use HH:MM (24-hour) format for opening time.',
  ),
  closeTime: z.union([z.string().trim(), z.null()]).optional().transform(v => {
    if (v === undefined) return undefined;
    if (v === null || v === '') return null;
    return v;
  }).refine(
    v => v === undefined || v === null || timeRegex.test(v),
    'Use HH:MM (24-hour) format for closing time.',
  ),
  description: nullableTrimmed(220),
}).strict();

export const vendorItemCreateSchema = z.object({
  name: z.string().trim().min(1, 'Enter an item name.').max(60, 'Keep the item name under 60 characters.'),
  description: nullableTrimmed(160),
  pricePaise: z.number().int('Price must be a whole number of paise.').min(100, 'Price must be at least ₹1.').max(1_000_000, 'Price cannot exceed ₹10,000.'),
  category: z.enum(VENDOR_ITEM_CATEGORIES),
  available: z.boolean().optional(),
}).strict();

export const vendorItemPatchSchema = z.object({
  name: z.string().trim().min(1, 'Enter an item name.').max(60, 'Keep the item name under 60 characters.').optional(),
  description: nullableTrimmed(160),
  pricePaise: z.number().int('Price must be a whole number of paise.').min(100, 'Price must be at least ₹1.').max(1_000_000, 'Price cannot exceed ₹10,000.').optional(),
  category: z.enum(VENDOR_ITEM_CATEGORIES).optional(),
  available: z.boolean().optional(),
}).strict().refine(
  v => v.name !== undefined || v.description !== undefined || v.pricePaise !== undefined || v.category !== undefined || v.available !== undefined,
  'Provide at least one field to update.',
);

type VendorProfileRow = {
  id: string;
  name: string;
  stall_number: string | null;
  category: string;
  zone: string | null;
  nearest_gate: string | null;
  contact_phone: string | null;
  open_time: string | null;
  close_time: string | null;
  description: string | null;
  updated_at: Date;
};

type VendorItemRow = {
  id: string;
  name: string;
  description: string | null;
  price_paise: number;
  category: string;
  available: boolean;
  sort_order: number;
  created_at: Date;
  updated_at: Date;
};

function mapProfile(row: VendorProfileRow) {
  return {
    id: row.id,
    name: row.name,
    stallNumber: row.stall_number,
    category: row.category,
    zone: row.zone,
    nearestGate: row.nearest_gate,
    contactPhone: row.contact_phone,
    openTime: row.open_time,
    closeTime: row.close_time,
    description: row.description,
    updatedAt: row.updated_at.toISOString(),
  };
}

function mapItem(row: VendorItemRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    pricePaise: row.price_paise,
    category: row.category,
    available: row.available,
    sortOrder: row.sort_order,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function validateHoursWindow(openTime: string | null, closeTime: string | null): string | null {
  if (openTime && closeTime) {
    if (timeToMinutes(closeTime) - timeToMinutes(openTime) < 30) {
      return 'Closing time must be at least 30 minutes after opening time.';
    }
  }
  return null;
}

const profileColumns = `id, name, stall_number, category, zone, nearest_gate, contact_phone, open_time, close_time, description, updated_at`;
const itemColumns = `id, name, description, price_paise, category, available, sort_order, created_at, updated_at`;

export function vendorWorkspaceRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: Role[]) => RequestHandler,
) {
  const router = Router();

  // Vendor: get own outlet/stall profile.
  router.get('/vendor/profile', authenticate, allow('vendor'), async (_req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();

    const row = (
      await pool.query<VendorProfileRow>(
        `SELECT ${profileColumns} FROM vendors WHERE fest_id = $1 AND id = $2`,
        [u.festId, u.vendorId],
      )
    ).rows[0];
    if (!row) throw new ApiError(404, 'NOT_FOUND', 'Vendor outlet not found.');

    res.json({ profile: mapProfile(row) });
  });

  // Vendor: update own outlet/stall profile (including outlet name).
  router.patch('/vendor/profile', authenticate, allow('vendor'), async (req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();
    const input = parse(vendorProfilePatchSchema, req.body);

    try {
      const updated = await transaction(pool, async db => {
        const current = (
          await db.query<VendorProfileRow>(
            `SELECT ${profileColumns} FROM vendors WHERE fest_id = $1 AND id = $2 FOR UPDATE`,
            [u.festId, u.vendorId],
          )
        ).rows[0];
        if (!current) throw new ApiError(404, 'NOT_FOUND', 'Vendor outlet not found.');

        const nextName = input.name !== undefined ? input.name : current.name;
        const nextCategory = input.category !== undefined ? input.category : current.category;
        const nextZone = input.zone !== undefined ? input.zone : current.zone;
        const nextNearestGate = input.nearestGate !== undefined ? input.nearestGate : current.nearest_gate;
        const nextContactPhone = input.contactPhone !== undefined ? input.contactPhone : current.contact_phone;
        const nextOpenTime = input.openTime !== undefined ? input.openTime : current.open_time;
        const nextCloseTime = input.closeTime !== undefined ? input.closeTime : current.close_time;
        const nextDescription = input.description !== undefined ? input.description : current.description;

        const hoursIssue = validateHoursWindow(nextOpenTime, nextCloseTime);
        if (hoursIssue) throw new ApiError(400, 'INVALID_HOURS', hoursIssue);

        const row = (
          await db.query<VendorProfileRow>(
            `UPDATE vendors
             SET name = $3,
                 category = $4,
                 zone = $5,
                 nearest_gate = $6,
                 contact_phone = $7,
                 open_time = $8,
                 close_time = $9,
                 description = $10,
                 updated_at = clock_timestamp()
             WHERE fest_id = $1 AND id = $2
             RETURNING ${profileColumns}`,
            [
              u.festId,
              u.vendorId,
              nextName,
              nextCategory,
              nextZone,
              nextNearestGate,
              nextContactPhone,
              nextOpenTime,
              nextCloseTime,
              nextDescription,
            ],
          )
        ).rows[0]!;

        await db.query(
          `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'vendor_profile_updated', 'vendor', $3)`,
          [u.festId, u.id, u.vendorId],
        );

        return mapProfile(row);
      });

      res.json({ profile: updated });
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === '23505') {
        throw new ApiError(409, 'DUPLICATE_NAME', 'Another stall in this fest already uses that name.');
      }
      throw error;
    }
  });

  // Vendor: list all menu items for own outlet.
  router.get('/vendor/items', authenticate, allow('vendor'), async (_req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();

    const rows = (
      await pool.query<VendorItemRow>(
        `SELECT ${itemColumns}
         FROM vendor_items
         WHERE fest_id = $1 AND vendor_id = $2
         ORDER BY category ASC, sort_order ASC, created_at ASC, id ASC`,
        [u.festId, u.vendorId],
      )
    ).rows;

    res.json({ items: rows.map(mapItem) });
  });

  // Vendor: create a new menu item.
  router.post('/vendor/items', authenticate, allow('vendor'), async (req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();
    const input = parse(vendorItemCreateSchema, req.body);

    const item = await transaction(pool, async db => {
      const id = randomUUID();
      const row = (
        await db.query<VendorItemRow>(
          `INSERT INTO vendor_items (id, fest_id, vendor_id, name, description, price_paise, category, available)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING ${itemColumns}`,
          [
            id,
            u.festId,
            u.vendorId,
            input.name,
            input.description ?? null,
            input.pricePaise,
            input.category,
            input.available ?? true,
          ],
        )
      ).rows[0]!;

      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'vendor_item_created', 'vendor_item', $3)`,
        [u.festId, u.id, id],
      );

      return mapItem(row);
    });

    res.status(201).json({ item });
  });

  // Vendor: edit an existing menu item or toggle its availability.
  router.patch('/vendor/items/:itemId', authenticate, allow('vendor'), async (req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();
    const itemId = parse(uuid, req.params.itemId);
    const input = parse(vendorItemPatchSchema, req.body);

    const item = await transaction(pool, async db => {
      const current = (
        await db.query<VendorItemRow>(
          `SELECT ${itemColumns}
           FROM vendor_items
           WHERE fest_id = $1 AND vendor_id = $2 AND id = $3
           FOR UPDATE`,
          [u.festId, u.vendorId, itemId],
        )
      ).rows[0];
      if (!current) throw new ApiError(404, 'NOT_FOUND', 'Menu item not found.');

      const onlyToggle =
        input.available !== undefined &&
        input.name === undefined &&
        input.description === undefined &&
        input.pricePaise === undefined &&
        input.category === undefined;

      const row = (
        await db.query<VendorItemRow>(
          `UPDATE vendor_items
           SET name = $4,
               description = $5,
               price_paise = $6,
               category = $7,
               available = $8,
               updated_at = clock_timestamp()
           WHERE fest_id = $1 AND vendor_id = $2 AND id = $3
           RETURNING ${itemColumns}`,
          [
            u.festId,
            u.vendorId,
            itemId,
            input.name !== undefined ? input.name : current.name,
            input.description !== undefined ? input.description : current.description,
            input.pricePaise !== undefined ? input.pricePaise : current.price_paise,
            input.category !== undefined ? input.category : current.category,
            input.available !== undefined ? input.available : current.available,
          ],
        )
      ).rows[0]!;

      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, $3, 'vendor_item', $4)`,
        [u.festId, u.id, onlyToggle ? 'vendor_item_toggled' : 'vendor_item_updated', itemId],
      );

      return mapItem(row);
    });

    res.json({ item });
  });

  // Vendor: delete a menu item from own outlet.
  router.delete('/vendor/items/:itemId', authenticate, allow('vendor'), async (req, res) => {
    const u = principal(res);
    if (!u.vendorId) throw forbidden();
    const itemId = parse(uuid, req.params.itemId);

    await transaction(pool, async db => {
      const deleted = await db.query(
        'DELETE FROM vendor_items WHERE fest_id = $1 AND vendor_id = $2 AND id = $3 RETURNING id',
        [u.festId, u.vendorId, itemId],
      );
      if (!deleted.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Menu item not found.');

      await db.query(
        `INSERT INTO audit_events (fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'vendor_item_deleted', 'vendor_item', $3)`,
        [u.festId, u.id, itemId],
      );
    });

    res.json({ ok: true, id: itemId });
  });

  return router;
}
