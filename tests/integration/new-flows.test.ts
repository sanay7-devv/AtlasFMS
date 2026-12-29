import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createApp } from '../../server/app.ts';
import { getConfig } from '../../server/config.ts';
import { createPool } from '../../server/db.ts';
import { migrate } from '../../server/migrate.ts';
import { DEMO_PASSWORD, demoVenues, FEST, seed } from '../../server/seed.ts';

test('notifications, event proposals, outsider/student passes, show-gate idempotency and admin read views', async () => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, 'TEST_DATABASE_URL required');
  assert.equal(new URL(url).pathname, '/pearlops_test');
  const origin = 'http://localhost:5173';
  const config = getConfig({
    DATABASE_URL: url,
    APP_ORIGIN: origin,
    NODE_ENV: 'test',
    DATABASE_TLS: process.env.DATABASE_TLS,
    COUPON_TOKEN_KEY: randomBytes(32).toString('hex'),
  });
  const pool = createPool(config);
  const previous = process.env.ALLOW_DEMO_RESET;
  let server: ReturnType<Awaited<ReturnType<typeof createApp>>['listen']> | undefined;
  try {
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name, 'pearlops_test');
    await migrate(pool);
    process.env.ALLOW_DEMO_RESET = '1';
    await seed(pool, { reset: true, festDays: 10 });
    const festRow = (await pool.query<{ starts_at: Date; ends_at: Date }>('SELECT starts_at, ends_at FROM fests WHERE id = $1', [FEST])).rows[0]!;
    const slotStart = new Date(festRow.starts_at.getTime() + 25 * 60 * 60_000).toISOString();
    const slotEnd = new Date(festRow.starts_at.getTime() + 27 * 60 * 60_000).toISOString();

    const app = await createApp(pool, config);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const base = `http://127.0.0.1:${addr.port}/api`;

    const req = async (path: string, cookie = '', body?: unknown) => {
      const res = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: origin }),
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return {
        status: res.status,
        cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '',
        data: text ? JSON.parse(text) : {},
      };
    };

    const loginAs = async (email: string) => {
      const r = await req('/auth/login', '', { email, password: DEMO_PASSWORD });
      assert.equal(r.status, 200);
      return r.cookie;
    };

    const admin = await loginAs('admin@example.test');
    const org = await loginAs('organiser@example.test');
    const vendor = await loginAs('vendor@example.test');
    const gate = await loginAs('gate@example.test');
    const student = await loginAs('attendee@example.test');

    // Register a fresh outsider account and verify server enforces outsider role.
    const outsiderReg = await req('/auth/register', '', {
      email: 'outsider-test@example.test',
      password: DEMO_PASSWORD,
      displayName: 'Test Outsider',
      accountType: 'outsider',
    });
    assert.equal(outsiderReg.status, 201);
    const outsider = outsiderReg.cookie;
    assert.equal((await req('/auth/me', outsider)).data.user.role, 'outsider');

    // Club submits a pending proshow proposal with capacity 1 so we can test waitlist atomicity.
    const proposalId = randomUUID();
    const proposeRes = await req('/event-proposals', org, {
      id: proposalId,
      title: 'Secret Pending Proshow',
      category: 'proshow',
      description: 'Live band night for concurrency testing.',
      prizePoolPaise: 0,
      outsiderFeePaise: 20000,
      capacity: 1,
      slots: [{ venueId: demoVenues[0].id, startsAt: slotStart, endsAt: slotEnd, dayLabel: 'Day 1' }],
    });
    assert.equal(proposeRes.status, 201);

    // Unpublished proposal MUST NOT appear in /public/events or /events or /notifications for students/outsiders/gate!
    const pubBefore = await req('/public/events');
    assert.equal(pubBefore.status, 200);
    assert.equal(pubBefore.data.events.some((e: { id: string }) => e.id === proposalId), false);
    assert.equal((await req('/events', student)).data.events.some((e: { id: string }) => e.id === proposalId), false);
    assert.equal((await req('/events', outsider)).data.events.some((e: { id: string }) => e.id === proposalId), false);

    // Verify /api/notifications returns 200 (no SQL crashes!) for EVERY role, including after creating a booking & redemption.
    for (const [roleName, cookie] of [['admin', admin], ['organiser', org], ['vendor', vendor], ['gate', gate], ['student', student], ['outsider', outsider]] as const) {
      const notif = await req('/notifications', cookie);
      assert.equal(notif.status, 200, `Notifications failed for ${roleName}`);
      assert.ok(Array.isArray(notif.data.items));
      assert.equal(notif.data.items.some((i: { title: string }) => i.title.includes('Secret Pending Proshow')), false, `Unpublished event leaked to ${roleName}`);
    }

    // Also test vendor notification after a real coupon redemption (exercises coupon_id::text AS id fix!).
    const topup = await req('/wallet/topup', outsider, { amountPaise: 50000, requestId: randomUUID() });
    assert.equal(topup.status, 201);
    const coupon = await req('/wallet/coupons', outsider, { amountPaise: 12345, vendorId: '00000000-0000-4000-8000-000000000021', requestId: randomUUID() });
    assert.equal(coupon.status, 201);
    const couponCode = (await req(`/wallet/coupons/${coupon.data.couponId}/code`, outsider)).data.code;
    const redeem = await req('/vendor/coupons/redeem', vendor, { code: couponCode, requestId: randomUUID() });
    assert.equal(redeem.status, 201);
    const vendorNotif = await req('/notifications', vendor);
    assert.equal(vendorNotif.status, 200);
    assert.ok(vendorNotif.data.items.some((i: { title: string }) => i.title.includes('123.45')), 'Expected exact paise in vendor notification');

    // Admin approves & publishes the proshow proposal.
    const approve = await req(`/event-proposals/${proposalId}/decision`, admin, { decision: 'approve' });
    assert.equal(approve.status, 200);
    assert.equal(approve.data.status, 'published');
    assert.equal((await req('/public/events')).data.events.some((e: { id: string }) => e.id === proposalId), true);

    // Concurrent registration for capacity=1: student (₹0) vs outsider (₹200) -> exactly 1 confirmed and 1 waitlisted!
    const [r1, r2] = await Promise.all([
      req(`/events/${proposalId}/register`, student, { requestId: randomUUID() }),
      req(`/events/${proposalId}/register`, outsider, { requestId: randomUUID() }),
    ]);
    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    const statuses = [r1.data.status, r2.data.status].sort();
    assert.deepEqual(statuses, ['confirmed', 'waitlisted']);

    const winner = r1.data.status === 'confirmed' ? { cookie: student, passId: r1.data.passId } : { cookie: outsider, passId: r2.data.passId };
    const showCode = (await req(`/events/passes/${winner.passId}/code`, winner.cookie)).data.code;
    assert.ok(showCode.startsWith('POS1:'));

    // Category-strict verification: comedy gate MUST reject a proshow pass!
    assert.equal((await req('/gate/show-verify', gate, { code: showCode, category: 'comedy' })).status, 409);
    // Proshow gate succeeds.
    assert.equal((await req('/gate/show-verify', gate, { code: showCode, category: 'proshow' })).status, 200);

    // Idempotent show check-in: same actor + requestId returns original receipt (200 replayed: true), different key denied (409).
    const checkinKey = randomUUID();
    const firstCheckin = await req('/gate/show-checkin', gate, { code: showCode, category: 'proshow', requestId: checkinKey });
    assert.equal(firstCheckin.status, 201);
    assert.equal(firstCheckin.data.replayed, false);
    const retryCheckin = await req('/gate/show-checkin', gate, { code: showCode, category: 'proshow', requestId: checkinKey });
    assert.equal(retryCheckin.status, 200);
    assert.equal(retryCheckin.data.replayed, true);
    assert.equal(retryCheckin.data.receipt.checkedAt, firstCheckin.data.receipt.checkedAt);
    const replayDifferentKey = await req('/gate/show-checkin', gate, { code: showCode, category: 'proshow', requestId: randomUUID() });
    assert.equal(replayDifferentKey.status, 409);

    // Admin read-only views all return 200 with real PostgreSQL numbers (non-admin denied 403).
    assert.equal((await req('/admin/sales', student)).status, 403);
    assert.equal((await req('/admin/attendance', student)).status, 403);
    assert.equal((await req('/admin/audit', student)).status, 403);
    const sales = await req('/admin/sales', admin);
    assert.equal(sales.status, 200);
    assert.equal(sales.data.totalPaise, '12345');
    assert.equal(sales.data.count, 1);
    const attendance = await req('/admin/attendance', admin);
    assert.equal(attendance.status, 200);
    assert.equal(attendance.data.showCheckins, 1);
    const audit = await req('/admin/audit', admin);
    assert.equal(audit.status, 200);
    assert.ok(audit.data.items.length >= 5);

    console.log('Verified notifications (all roles, exact paise, no leak), proposals/publish, concurrent seat-cap/waitlist, category-strict idempotent show check-in and admin read views.');
  } finally {
    if (previous === undefined) delete process.env.ALLOW_DEMO_RESET; else process.env.ALLOW_DEMO_RESET = previous;
    if (server) await new Promise(resolve => server!.close(resolve));
    await pool.end();
  }
});
