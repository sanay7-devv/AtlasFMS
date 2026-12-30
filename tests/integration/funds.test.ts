import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { DEMO_PASSWORD, demoVenues, FEST, seed } from '../../server/db/seed.ts';
import { seedClubsAndAdmins } from '../../server/db/seed-clubs.ts';

test('real PostgreSQL multi-club isolation, funds/bills 10% safe margin, conflict check and 48h cancellation', async () => {
  const testUrl = process.env.TEST_DATABASE_URL;
  assert.ok(testUrl, 'TEST_DATABASE_URL required; must point to a disposable pearlops_test database');
  assert.equal(new URL(testUrl).pathname, '/pearlops_test');
  const config = getConfig({
    DATABASE_URL: testUrl,
    APP_ORIGIN: 'http://localhost:5173',
    NODE_ENV: 'test',
    DATABASE_TLS: process.env.DATABASE_TLS,
  });
  const pool = createPool(config);
  let server: ReturnType<Awaited<ReturnType<typeof createApp>>['listen']> | undefined;
  const previous = process.env.ALLOW_DEMO_RESET;
  try {
    await migrate(pool);
    process.env.ALLOW_DEMO_RESET = '1';
    await seed(pool, { reset: true });
    await seedClubsAndAdmins(pool);
    const app = await createApp(pool, config);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = 'http://127.0.0.1:' + address.port + '/api';

    async function req(path: string, cookie = '', body?: unknown) {
      const r = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body === undefined ? {} : { Origin: config.appOrigin, 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' };
    }

    const amp = (await req('/auth/login', '', { email: 'amp@example.test', password: DEMO_PASSWORD })).cookie;
    const cypher = (await req('/auth/login', '', { email: 'cypher@example.test', password: DEMO_PASSWORD })).cookie;
    const adminFinance = (await req('/auth/login', '', { email: 'admin-finance@example.test', password: DEMO_PASSWORD })).cookie;
    const adminVenues = (await req('/auth/login', '', { email: 'admin-venues@example.test', password: DEMO_PASSWORD })).cookie;
    assert.ok(amp && cypher && adminFinance && adminVenues);

    // 1. Fund request creation + multi-club isolation
    const fundId = randomUUID();
    const createdFund = await req('/funds', amp, {
      id: fundId,
      title: 'Mic stand rental',
      category: 'equipment',
      purpose: 'Stage sound setup',
      requestedPaise: 1000_00,
    });
    assert.equal(createdFund.status, 201);
    assert.equal((await req('/funds', amp, {
      id: fundId,
      title: 'Mic stand rental',
      category: 'equipment',
      purpose: 'Stage sound setup',
      requestedPaise: 1000_00,
    })).status, 200);
    assert.equal((await req('/funds', cypher)).data.requests.length, 0);

    // 2. Bill cannot be submitted before approval
    const pdfReceipt = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%receipt\n').toString('base64');
    assert.equal((await req('/reimbursements', amp, {
      id: randomUUID(),
      fundRequestId: fundId,
      vendorName: 'Audio Shop',
      billDate: '2026-12-28',
      amountPaise: 500_00,
      receiptDataUrl: pdfReceipt,
    })).status, 400);

    // 3. Finance admin approves ₹1,000.00 -> max allowed with 10% safe margin is ₹1,100.00
    assert.equal((await req(`/funds/${fundId}/decision`, adminFinance, {
      decision: 'approve',
      approvedPaise: 1000_00,
    })).status, 200);

    // Other club cannot submit against AMP's fund request
    assert.equal((await req('/reimbursements', cypher, {
      id: randomUUID(),
      fundRequestId: fundId,
      vendorName: 'Other Shop',
      billDate: '2026-12-28',
      amountPaise: 100_00,
      receiptDataUrl: pdfReceipt,
    })).status, 404);

    // Bill within 10% safe margin (₹1,050.00) is accepted and flagged withinMargin=true
    const billId = randomUUID();
    const okBill = await req('/reimbursements', amp, {
      id: billId,
      fundRequestId: fundId,
      vendorName: 'Audio Shop',
      billDate: '2026-12-28',
      amountPaise: 1050_00,
      receiptDataUrl: pdfReceipt,
    });
    assert.equal(okBill.status, 201);
    assert.equal(okBill.data.withinMargin, true);

    // Additional bill pushing cumulative total above 110% (₹1,050 + ₹60 = ₹1,110) is hard-blocked
    assert.equal((await req('/reimbursements', amp, {
      id: randomUUID(),
      fundRequestId: fundId,
      vendorName: 'Audio Shop',
      billDate: '2026-12-28',
      amountPaise: 60_00,
      receiptDataUrl: pdfReceipt,
    })).status, 400);

    // Other club cannot fetch AMP's receipt; finance admin can
    assert.equal((await req(`/reimbursements/${billId}/receipt`, cypher)).status, 404);
    assert.equal((await req(`/reimbursements/${billId}/receipt`, adminFinance)).status, 200);

    // 4. Booking availability privacy, conflict check, and 48h cancellation rule
    const fest = (await pool.query('SELECT starts_at FROM fests WHERE id=$1', [FEST])).rows[0];
    const farStart = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const farEnd = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000).toISOString();
    const bookingId = randomUUID();
    assert.equal((await req('/bookings', amp, {
      id: bookingId,
      venueId: demoVenues[0].id,
      startsAt: farStart,
      endsAt: farEnd,
      purpose: 'Private soundcheck',
      headcount: 40,
      requirements: 'Drum kit',
    })).status, 201);

    // Cypher sees "Reserved slot" (not AMP's private purpose)
    const availCypher = await req('/bookings/availability', cypher);
    const ampBlock = availCypher.data.blocks.find((b: { id: string }) => b.id === bookingId);
    assert.equal(ampBlock.title, 'Reserved slot');
    assert.equal(ampBlock.mine, false);

    // Conflict check suggests free alternative rooms
    const check = await req('/bookings/check', cypher, {
      venueId: demoVenues[0].id,
      startsAt: farStart,
      endsAt: farEnd,
      headcount: 40,
    });
    assert.ok(check.data.conflict);
    assert.ok(check.data.freeRooms.length >= 1);

    // Venues admin approves booking; AMP cancels it (>48h prior -> allowed)
    assert.equal((await req(`/bookings/${bookingId}/decision`, adminVenues, { decision: 'approve' })).status, 200);
    assert.equal((await req(`/bookings/${bookingId}/cancel`, amp, {})).status, 200);

    // Near-term approved booking (<48h prior) cannot be cancelled by club
    const nearId = randomUUID();
    const nearStart = new Date(Math.max(Date.now() + 4 * 60 * 60 * 1000, new Date(fest.starts_at).getTime() + 60 * 60 * 1000)).toISOString();
    const nearEnd = new Date(Date.parse(nearStart) + 60 * 60 * 1000).toISOString();
    assert.equal((await req('/bookings', amp, {
      id: nearId,
      venueId: demoVenues[1].id,
      startsAt: nearStart,
      endsAt: nearEnd,
      purpose: 'Urgent rehearsal',
      headcount: 20,
      requirements: '',
    })).status, 201);
    assert.equal((await req(`/bookings/${nearId}/decision`, adminVenues, { decision: 'approve' })).status, 200);
    assert.equal((await req(`/bookings/${nearId}/cancel`, amp, {})).status, 400);
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await pool.end();
    if (previous === undefined) delete process.env.ALLOW_DEMO_RESET; else process.env.ALLOW_DEMO_RESET = previous;
  }
});
