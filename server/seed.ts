import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { createPool, transaction } from './db.ts';
import { getConfig } from './config.ts';
import { hashPassword, type Role } from './security.ts';
import { migrate } from './migrate.ts';

export const FEST = '00000000-0000-4000-8000-000000000001';
export const CLUB = '00000000-0000-4000-8000-000000000011';
export const OTHER_CLUB = '00000000-0000-4000-8000-000000000012';
export const VENDOR = '00000000-0000-4000-8000-000000000021';
export const OTHER_VENDOR = '00000000-0000-4000-8000-000000000022';
export const demoVenues = [
  {id:'00000000-0000-4000-8000-000000000031',name:'Auditorium A',location:'Academic block',capacity:220,equipment:['Stage','Audio system','Projector']},
  {id:'00000000-0000-4000-8000-000000000032',name:'Seminar Hall',location:'Lecture complex',capacity:90,equipment:['Projector','Whiteboard']},
  {id:'00000000-0000-4000-8000-000000000033',name:'Studio 2',location:'Activity centre',capacity:40,equipment:['Audio system']},
] as const;
export const DEMO_PASSWORD = 'PearlDemo!2026';
export const demoUsers = (['attendee','organiser','vendor','gate','admin'] as const).map((role, i) => ({
  id: '00000000-0000-4000-8000-00000000010' + (i + 1), role,
  email: role + '@example.test', name: 'Demo ' + role,
}));
export async function seed(pool: pg.Pool, options: { reset?: boolean; googleSubject?: string; festDays?: number } = {}) {
  const days = options.festDays ?? 60;
  if (!Number.isInteger(days) || days < 3 || days > 90) throw new Error('Demo fest duration must be 3–90 whole days');
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(78264212)');
    if (options.reset) {
      // Never cascade into future domain tables or arbitrary databases.
      const db = await client.query('SELECT current_database() AS name');
      if (!/^pearlops_(dev|test)$/.test(db.rows[0].name) || process.env.NODE_ENV === 'production' ||
          process.env.ALLOW_DEMO_RESET !== '1') throw new Error('Demo reset refused');
      await client.query('TRUNCATE announcements, reimbursement_bills, fund_requests, event_slots, event_passes, fest_events, checkins, entry_passes, guests, vendor_payments, vendor_payment_qrs, wallet_transfers, wallet_transfer_tokens, coupon_redemptions, wallet_entries, coupons, wallets, booking_requests, venues, audit_events, oauth_states, sessions, identities, role_memberships, users, clubs, vendors, fests RESTART IDENTITY');
    }
    await client.query(`INSERT INTO fests(id,name,starts_at,ends_at)
      VALUES($1,'ATLAS Demo Fest',date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata',
      (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') + make_interval(days => $2::int)) AT TIME ZONE 'Asia/Kolkata')
      ON CONFLICT(id) DO NOTHING`, [FEST,days]);
    const live = await client.query('SELECT ends_at > now() AS active FROM fests WHERE id=$1',[FEST]);
    if (!live.rows[0]?.active) throw new Error('Demo fest has ended. Review README before explicitly resetting the disposable demo database. Existing data was not changed.');
    for (const [id, name] of [[CLUB,'Rhythm Collective'],[OTHER_CLUB,'Frame Society']])
      await client.query('INSERT INTO clubs(id,fest_id,name) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[id,FEST,name]);
    for (const [id, name] of [[VENDOR,'Canteen Corner'],[OTHER_VENDOR,'Snack Studio']])
      await client.query('INSERT INTO vendors(id,fest_id,name) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[id,FEST,name]);
    for(const venue of demoVenues)
      await client.query('INSERT INTO venues(id,fest_id,name,location,capacity,equipment) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING',
        [venue.id,FEST,venue.name,venue.location,venue.capacity,venue.equipment]);
    for (const user of demoUsers) {
      await client.query('INSERT INTO users(id,email,display_name) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',[user.id,user.email,user.name]);
      await client.query("INSERT INTO identities(user_id,provider,subject,password_hash) VALUES($1,'password',$2,$3) ON CONFLICT(user_id,provider) DO NOTHING",[user.id,user.email,passwordHash]);
      const role: Role = user.role;
      await client.query('INSERT INTO role_memberships(user_id,fest_id,role,club_id,vendor_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id) DO NOTHING',
        [user.id,FEST,role,role === 'organiser' ? CLUB : null,role === 'vendor' ? VENDOR : null]);
    }
    const adminUserId = demoUsers.find(u => u.role === 'admin')!.id;
    const demoAnnouncements: {
      id: string;
      tag: string;
      title: string;
      body: string;
      tone: 'info' | 'highlight' | 'warning';
      targetRoles: string[];
      targetPage: string | null;
      pinned: boolean;
      published: boolean;
    }[] = [
      {
        id: '00000000-0000-4000-8000-000000000301',
        tag: 'Schedule',
        title: 'Demo: Main stage doors open 30 min early',
        body: 'Synthetic notice: keep your entry QR ready before joining the queue at Main Gate.',
        tone: 'highlight',
        targetRoles: ['attendee', 'outsider', 'vendor', 'gate'],
        targetPage: 'events',
        pinned: true,
        published: true,
      },
      {
        id: '00000000-0000-4000-8000-000000000302',
        tag: 'Wallet',
        title: 'Demo: Cashless stall QR payments are live',
        body: 'Synthetic notice: top up mock balance and scan stall QR codes for instant confirmation.',
        tone: 'info',
        targetRoles: ['attendee', 'outsider', 'vendor'],
        targetPage: 'wallet',
        pinned: false,
        published: true,
      },
      {
        id: '00000000-0000-4000-8000-000000000303',
        tag: 'Gate ops',
        title: 'Demo: Check lane signage during peak entry',
        body: 'Synthetic notice: verify student/outsider entry passes separately from proshow QR codes.',
        tone: 'warning',
        targetRoles: ['gate'],
        targetPage: 'gate',
        pinned: false,
        published: true,
      },
      {
        id: '00000000-0000-4000-8000-000000000304',
        tag: 'Lost & found',
        title: 'Demo draft: Blue bottle at the info desk',
        body: 'Synthetic draft notice: only visible to fest admins until published.',
        tone: 'info',
        targetRoles: ['attendee', 'outsider'],
        targetPage: null,
        pinned: false,
        published: false,
      },
    ];
    for (const notice of demoAnnouncements) {
      await client.query(
        `INSERT INTO announcements (
           id, fest_id, author_id, tag, title, body, tone, target_roles, target_page, pinned, published, published_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8::text[], $9, $10, $11,
           CASE WHEN $11 THEN now() ELSE NULL END
         )
         ON CONFLICT (id) DO NOTHING`,
        [
          notice.id,
          FEST,
          adminUserId,
          notice.tag,
          notice.title,
          notice.body,
          notice.tone,
          notice.targetRoles,
          notice.targetPage,
          notice.pinned,
          notice.published,
        ],
      );
    }
    if (options.googleSubject) {
      // Explicit administrative provisioning only; never link based on a Google email.
      await client.query("INSERT INTO identities(user_id,provider,subject) VALUES($1,'google',$2) ON CONFLICT(user_id,provider) DO NOTHING",
        [demoUsers[0]!.id,options.googleSubject]);
      const existing = await client.query("SELECT subject FROM identities WHERE user_id=$1 AND provider='google'",[demoUsers[0]!.id]);
      if (existing.rows[0]?.subject !== options.googleSubject) throw new Error('Existing Google binding differs; review explicitly');
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = getConfig();
  const pool = createPool(config);
  try { await migrate(pool); await seed(pool, { reset: process.argv.includes('--reset'), googleSubject: config.google?.subject, festDays:Number(process.env.DEMO_FEST_DAYS ?? 3) }); console.log('Synthetic seed ready'); }
  finally { await pool.end(); }
}


