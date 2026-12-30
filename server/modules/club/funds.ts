import { Router, type RequestHandler } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { transaction } from '../../shared/db.ts';
import { ApiError, forbidden, parse, principal } from '../../shared/http.ts';
import { validateReceiptDataUrl } from '../../shared/security.ts';

export const SAFE_MARGIN_PERCENT = 10;

export function maxBillAllowedPaise(approvedPaise: number): number {
  return Math.floor((approvedPaise * (100 + SAFE_MARGIN_PERCENT)) / 100);
}

const uuid = z.string().uuid();
const categories = ['logistics', 'equipment', 'production', 'hospitality', 'publicity', 'other'] as const;

const createFundInput = z.object({
  id: uuid,
  eventId: uuid.nullable().optional(),
  title: z.string().trim().min(1, 'Title is required.').max(120),
  category: z.enum(categories),
  purpose: z.string().trim().min(1, 'Purpose is required.').max(1000),
  requestedPaise: z.number().int().min(100, 'Minimum request is ₹1.').max(100_000_000),
}).strict();

const fundDecisionInput = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('approve'),
    approvedPaise: z.number().int().min(100).max(100_000_000),
    adminNote: z.string().trim().max(500).optional(),
  }).strict(),
  z.object({
    decision: z.literal('reject'),
    adminNote: z.string().trim().min(1, 'Rejection reason is required.').max(500),
  }).strict(),
  z.object({
    decision: z.literal('disburse'),
    adminNote: z.string().trim().max(500).optional(),
  }).strict(),
]);

const createBillInput = z.object({
  id: uuid,
  fundRequestId: uuid,
  vendorName: z.string().trim().min(1, 'Vendor name is required.').max(120),
  billNumber: z.string().trim().max(60).optional(),
  billDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  description: z.string().trim().max(500).optional(),
  amountPaise: z.number().int().min(100, 'Minimum bill amount is ₹1.').max(100_000_000),
  receiptDataUrl: z.string().min(1, 'Attach a receipt image or PDF.'),
}).strict();

const billDecisionInput = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('approve'),
    adminNote: z.string().trim().max(500).optional(),
  }).strict(),
  z.object({
    decision: z.literal('reject'),
    adminNote: z.string().trim().min(1, 'Rejection reason is required.').max(500),
  }).strict(),
  z.object({
    decision: z.literal('reimburse'),
    adminNote: z.string().trim().max(500).optional(),
  }).strict(),
]);

const notFound = (what: string) => new ApiError(404, 'NOT_FOUND', `${what} not found.`);

export function fundsRoutes(
  pool: pg.Pool,
  authenticate: RequestHandler,
  allow: (...roles: ('admin' | 'organiser')[]) => RequestHandler,
) {
  const router = Router();

  // List fund requests + billed totals (club sees only its own club_id; admin sees all clubs in fest)
  router.get('/funds', authenticate, allow('admin', 'organiser'), async (_req, res) => {
    const user = principal(res);
    const clubScope = user.role === 'admin' ? null : user.clubId;
    if (user.role === 'organiser' && !clubScope) throw forbidden();

    const result = await pool.query(
      `SELECT f.id,
              f.club_id AS "clubId",
              c.name AS "clubName",
              f.event_id AS "eventId",
              e.title AS "eventTitle",
              f.title,
              f.category,
              f.purpose,
              f.requested_paise AS "requestedPaise",
              f.approved_paise AS "approvedPaise",
              f.status,
              f.admin_note AS "adminNote",
              f.created_at AS "createdAt",
              f.decided_at AS "decidedAt",
              f.disbursed_at AS "disbursedAt",
              u.display_name AS "requestedByName",
              d.display_name AS "decidedByName",
              COALESCE((
                SELECT sum(b.amount_paise)::int
                FROM reimbursement_bills b
                WHERE b.fund_request_id = f.id AND b.status <> 'rejected'
              ), 0) AS "billedPaise"
       FROM fund_requests f
       JOIN clubs c ON c.id = f.club_id AND c.fest_id = f.fest_id
       JOIN users u ON u.id = f.requested_by
       LEFT JOIN users d ON d.id = f.decided_by
       LEFT JOIN fest_events e ON e.id = f.event_id
       WHERE f.fest_id = $1 AND ($2::uuid IS NULL OR f.club_id = $2)
       ORDER BY CASE WHEN f.status = 'pending' THEN 0 WHEN f.status = 'approved' THEN 1 ELSE 2 END,
                f.created_at DESC`,
      [user.festId, clubScope],
    );

    const rows = result.rows.map(r => ({
      ...r,
      maxAllowedPaise: r.approvedPaise !== null ? maxBillAllowedPaise(r.approvedPaise) : null,
    }));

    const totals = rows.reduce(
      (acc, r) => {
        acc.requestedPaise += r.requestedPaise;
        if (r.approvedPaise) acc.approvedPaise += r.approvedPaise;
        if (r.status === 'disbursed' && r.approvedPaise) acc.disbursedPaise += r.approvedPaise;
        acc.billedPaise += r.billedPaise;
        return acc;
      },
      { requestedPaise: 0, approvedPaise: 0, disbursedPaise: 0, billedPaise: 0 },
    );

    res.json({ requests: rows, totals, safeMarginPercent: SAFE_MARGIN_PERCENT });
  });

  // Create fund request (organiser only, idempotent)
  router.post('/funds', authenticate, allow('organiser'), async (req, res) => {
    const user = principal(res);
    if (!user.clubId) throw forbidden();
    const input = parse(createFundInput, req.body);

    const outcome = await transaction(pool, async client => {
      if (input.eventId) {
        const ev = await client.query(
          `SELECT id FROM fest_events WHERE id=$1 AND fest_id=$2 AND club_id=$3`,
          [input.eventId, user.festId, user.clubId],
        );
        if (!ev.rowCount) throw notFound('Club event');
      }

      const inserted = await client.query(
        `INSERT INTO fund_requests(id, fest_id, club_id, event_id, requested_by, title, category, purpose, requested_paise)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [input.id, user.festId, user.clubId, input.eventId ?? null, user.id, input.title, input.category, input.purpose, input.requestedPaise],
      );
      if (inserted.rowCount) {
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'fund_requested', 'fund_request', $3)`,
          [user.festId, user.id, input.id],
        );
        return { created: true, id: input.id };
      }

      const existing = await client.query(
        `SELECT id FROM fund_requests
         WHERE id=$1 AND fest_id=$2 AND club_id=$3 AND requested_by=$4 AND title=$5 AND requested_paise=$6`,
        [input.id, user.festId, user.clubId, user.id, input.title, input.requestedPaise],
      );
      if (!existing.rowCount) throw new ApiError(409, 'REQUEST_ID_USED', 'Request identifier already used.');
      return { created: false, id: input.id };
    });

    res.status(outcome.created ? 201 : 200).json({ id: outcome.id });
  });

  // Admin decision on fund request (approve / reject / disburse)
  router.post('/funds/:id/decision', authenticate, allow('admin'), async (req, res) => {
    const id = parse(uuid, req.params.id);
    const input = parse(fundDecisionInput, req.body);
    const user = principal(res);

    const outcome = await transaction(pool, async client => {
      const found = await client.query(
        `SELECT * FROM fund_requests WHERE id=$1 AND fest_id=$2 FOR UPDATE`,
        [id, user.festId],
      );
      const row = found.rows[0];
      if (!row) throw notFound('Fund request');

      if (input.decision === 'approve') {
        if (row.status === 'approved' && row.approved_paise === input.approvedPaise) return { status: 'approved' };
        if (row.status !== 'pending') throw new ApiError(409, 'ALREADY_DECIDED', 'Only pending fund requests can be approved.');
        await client.query(
          `UPDATE fund_requests
           SET status='approved', approved_paise=$1, admin_note=$2, decided_by=$3, decided_at=now()
           WHERE id=$4 AND fest_id=$5`,
          [input.approvedPaise, input.adminNote || null, user.id, id, user.festId],
        );
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'fund_approved', 'fund_request', $3)`,
          [user.festId, user.id, id],
        );
        return { status: 'approved' };
      }

      if (input.decision === 'reject') {
        if (row.status === 'rejected') return { status: 'rejected' };
        if (row.status !== 'pending') throw new ApiError(409, 'ALREADY_DECIDED', 'Only pending fund requests can be rejected.');
        await client.query(
          `UPDATE fund_requests
           SET status='rejected', admin_note=$1, decided_by=$2, decided_at=now()
           WHERE id=$3 AND fest_id=$4`,
          [input.adminNote, user.id, id, user.festId],
        );
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'fund_rejected', 'fund_request', $3)`,
          [user.festId, user.id, id],
        );
        return { status: 'rejected' };
      }

      // disburse
      if (row.status === 'disbursed') return { status: 'disbursed' };
      if (row.status !== 'approved') throw new ApiError(409, 'NOT_APPROVED', 'Approve the fund request before marking disbursed.');
      await client.query(
        `UPDATE fund_requests
         SET status='disbursed', disbursed_at=now(), admin_note=COALESCE($1, admin_note)
         WHERE id=$2 AND fest_id=$3`,
        [input.adminNote || null, id, user.festId],
      );
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'fund_disbursed', 'fund_request', $3)`,
        [user.festId, user.id, id],
      );
      return { status: 'disbursed' };
    });

    res.json(outcome);
  });

  // List reimbursement bills (excludes heavy receipt payload — fetch via /:id/receipt)
  router.get('/reimbursements', authenticate, allow('admin', 'organiser'), async (_req, res) => {
    const user = principal(res);
    const clubScope = user.role === 'admin' ? null : user.clubId;
    if (user.role === 'organiser' && !clubScope) throw forbidden();

    const result = await pool.query(
      `SELECT b.id,
              b.club_id AS "clubId",
              c.name AS "clubName",
              b.fund_request_id AS "fundRequestId",
              f.title AS "fundTitle",
              f.approved_paise AS "fundApprovedPaise",
              b.vendor_name AS "vendorName",
              b.bill_number AS "billNumber",
              b.bill_date::text AS "billDate",
              b.description,
              b.amount_paise AS "amountPaise",
              b.receipt_mime AS "receiptMime",
              b.within_margin AS "withinMargin",
              b.status,
              b.admin_note AS "adminNote",
              b.created_at AS "createdAt",
              b.decided_at AS "decidedAt",
              b.reimbursed_at AS "reimbursedAt",
              u.display_name AS "submittedByName",
              d.display_name AS "decidedByName"
       FROM reimbursement_bills b
       JOIN clubs c ON c.id = b.club_id AND c.fest_id = b.fest_id
       JOIN fund_requests f ON f.id = b.fund_request_id
       JOIN users u ON u.id = b.submitted_by
       LEFT JOIN users d ON d.id = b.decided_by
       WHERE b.fest_id = $1 AND ($2::uuid IS NULL OR b.club_id = $2)
       ORDER BY CASE WHEN b.status = 'submitted' THEN 0 WHEN b.status = 'approved' THEN 1 ELSE 2 END,
                b.created_at DESC`,
      [user.festId, clubScope],
    );

    res.json({ bills: result.rows, safeMarginPercent: SAFE_MARGIN_PERCENT });
  });

  // Fetch single receipt payload (strictly scoped to owner club or admin)
  router.get('/reimbursements/:id/receipt', authenticate, allow('admin', 'organiser'), async (req, res) => {
    const id = parse(uuid, req.params.id);
    const user = principal(res);
    const clubScope = user.role === 'admin' ? null : user.clubId;
    if (user.role === 'organiser' && !clubScope) throw forbidden();

    const result = await pool.query(
      `SELECT receipt_mime AS "mime", receipt_data_url AS "dataUrl", vendor_name AS "vendorName"
       FROM reimbursement_bills
       WHERE id=$1 AND fest_id=$2 AND ($3::uuid IS NULL OR club_id=$3)`,
      [id, user.festId, clubScope],
    );
    if (!result.rows[0]) throw notFound('Receipt');
    res.json(result.rows[0]);
  });

  // Submit reimbursement bill (requires prior approved/disbursed fund request, enforces 10% safe margin atomically)
  router.post('/reimbursements', authenticate, allow('organiser'), async (req, res) => {
    const user = principal(res);
    if (!user.clubId) throw forbidden();
    const input = parse(createBillInput, req.body);

    const check = validateReceiptDataUrl(input.receiptDataUrl);
    if (!check.ok) throw new ApiError(400, 'INVALID_RECEIPT', check.message);

    const outcome = await transaction(pool, async client => {
      // Lock the parent fund request so concurrent bill submissions cannot exceed the 110% cap.
      const fundRes = await client.query(
        `SELECT id, status, approved_paise
         FROM fund_requests
         WHERE id=$1 AND fest_id=$2 AND club_id=$3
         FOR UPDATE`,
        [input.fundRequestId, user.festId, user.clubId],
      );
      const fund = fundRes.rows[0];
      if (!fund) throw notFound('Approved fund request');
      if (fund.status !== 'approved' && fund.status !== 'disbursed') {
        throw new ApiError(400, 'FUND_NOT_APPROVED', 'Bills can only be submitted against an approved or disbursed fund request.');
      }

      const existing = await client.query(
        `SELECT id, amount_paise, within_margin FROM reimbursement_bills WHERE id=$1 AND fest_id=$2 AND club_id=$3`,
        [input.id, user.festId, user.clubId],
      );
      if (existing.rowCount) {
        if (existing.rows[0].amount_paise !== input.amountPaise) {
          throw new ApiError(409, 'REQUEST_ID_USED', 'Bill identifier already used.');
        }
        return { created: false, id: input.id, withinMargin: Boolean(existing.rows[0].within_margin) };
      }

      const sumRes = await client.query<{ total: number }>(
        `SELECT COALESCE(sum(amount_paise), 0)::int AS total
         FROM reimbursement_bills
         WHERE fund_request_id=$1 AND status <> 'rejected'`,
        [fund.id],
      );
      const approvedPaise = Number(fund.approved_paise);
      const maxAllowed = maxBillAllowedPaise(approvedPaise);
      const nextTotal = Number(sumRes.rows[0]?.total ?? 0) + input.amountPaise;

      if (nextTotal > maxAllowed) {
        const capRupees = (maxAllowed / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const approvedRupees = (approvedPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        throw new ApiError(
          400,
          'OVER_MARGIN',
          `Total bills would exceed the ${SAFE_MARGIN_PERCENT}% safe margin (max ₹${capRupees} on ₹${approvedRupees} approved).`,
        );
      }

      const withinMargin = nextTotal > approvedPaise;

      await client.query(
        `INSERT INTO reimbursement_bills(
           id, fest_id, club_id, fund_request_id, submitted_by, vendor_name, bill_number,
           bill_date, description, amount_paise, receipt_mime, receipt_data_url, within_margin
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [
          input.id,
          user.festId,
          user.clubId,
          fund.id,
          user.id,
          input.vendorName,
          input.billNumber || null,
          input.billDate,
          input.description ?? '',
          input.amountPaise,
          check.mime,
          input.receiptDataUrl,
          withinMargin,
        ],
      );
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'bill_submitted', 'reimbursement_bill', $3)`,
        [user.festId, user.id, input.id],
      );
      return { created: true, id: input.id, withinMargin };
    });

    res.status(outcome.created ? 201 : 200).json(outcome);
  });

  // Admin decision on reimbursement bill (approve / reject / mark reimbursed)
  router.post('/reimbursements/:id/decision', authenticate, allow('admin'), async (req, res) => {
    const id = parse(uuid, req.params.id);
    const input = parse(billDecisionInput, req.body);
    const user = principal(res);

    const outcome = await transaction(pool, async client => {
      const found = await client.query(
        `SELECT * FROM reimbursement_bills WHERE id=$1 AND fest_id=$2 FOR UPDATE`,
        [id, user.festId],
      );
      const row = found.rows[0];
      if (!row) throw notFound('Reimbursement bill');

      if (input.decision === 'approve') {
        if (row.status === 'approved') return { status: 'approved' };
        if (row.status !== 'submitted') throw new ApiError(409, 'ALREADY_DECIDED', 'Only submitted bills can be approved.');
        await client.query(
          `UPDATE reimbursement_bills
           SET status='approved', admin_note=$1, decided_by=$2, decided_at=now()
           WHERE id=$3 AND fest_id=$4`,
          [input.adminNote || null, user.id, id, user.festId],
        );
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'bill_approved', 'reimbursement_bill', $3)`,
          [user.festId, user.id, id],
        );
        return { status: 'approved' };
      }

      if (input.decision === 'reject') {
        if (row.status === 'rejected') return { status: 'rejected' };
        if (row.status !== 'submitted') throw new ApiError(409, 'ALREADY_DECIDED', 'Only submitted bills can be rejected.');
        await client.query(
          `UPDATE reimbursement_bills
           SET status='rejected', admin_note=$1, decided_by=$2, decided_at=now()
           WHERE id=$3 AND fest_id=$4`,
          [input.adminNote, user.id, id, user.festId],
        );
        await client.query(
          `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
           VALUES ($1, $2, 'bill_rejected', 'reimbursement_bill', $3)`,
          [user.festId, user.id, id],
        );
        return { status: 'rejected' };
      }

      // reimburse
      if (row.status === 'reimbursed') return { status: 'reimbursed' };
      if (row.status !== 'approved') throw new ApiError(409, 'NOT_APPROVED', 'Approve the bill before marking reimbursed.');
      await client.query(
        `UPDATE reimbursement_bills
         SET status='reimbursed', reimbursed_at=now(), admin_note=COALESCE($1, admin_note)
         WHERE id=$2 AND fest_id=$3`,
        [input.adminNote || null, id, user.festId],
      );
      await client.query(
        `INSERT INTO audit_events(fest_id, actor_id, action, entity_type, entity_id)
         VALUES ($1, $2, 'bill_reimbursed', 'reimbursement_bill', $3)`,
        [user.festId, user.id, id],
      );
      return { status: 'reimbursed' };
    });

    res.json(outcome);
  });

  return router;
}
