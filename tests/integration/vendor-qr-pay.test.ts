import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { DEMO_PASSWORD, FEST, OTHER_VENDOR, seed } from '../../server/db/seed.ts';
import { hashPassword } from '../../server/shared/security.ts';

test('real PostgreSQL vendor QR payments: static reuse, concurrent single-use order lock, locked amount enforcement, soundbox isolation, and admin sales totals', async () => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url);
  assert.equal(new URL(url).pathname, '/pearlops_test');
  const config = getConfig({
    DATABASE_URL: url,
    APP_ORIGIN: 'http://localhost:5173',
    NODE_ENV: 'test',
    DATABASE_TLS: process.env.DATABASE_TLS,
    COUPON_TOKEN_KEY: randomBytes(32).toString('hex'),
  });
  const pool = createPool(config);
  let server: ReturnType<Awaited<ReturnType<typeof createApp>>['listen']> | undefined;
  const prior = process.env.ALLOW_DEMO_RESET;

  try {
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name, 'pearlops_test');
    await migrate(pool);
    process.env.ALLOW_DEMO_RESET = '1';
    await seed(pool, { reset: true });

    // Seed a second vendor to verify cross-vendor soundbox isolation.
    const v2Id = randomUUID();
    await pool.query("INSERT INTO users(id,email,display_name) VALUES($1,'vendor2@example.test','Second Vendor')", [v2Id]);
    await pool.query("INSERT INTO identities(user_id,provider,subject,password_hash) VALUES($1,'password','vendor2@example.test',$2)", [v2Id, await hashPassword(DEMO_PASSWORD)]);
    await pool.query("INSERT INTO role_memberships(user_id,fest_id,role,vendor_id) VALUES($1,$2,'vendor',$3)", [v2Id, FEST, OTHER_VENDOR]);

    const app = await createApp(pool, config);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const base = `http://127.0.0.1:${addr.port}/api`;

    async function req(path: string, cookie = '', body?: unknown) {
      const res = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(cookie ? { Cookie: cookie } : {}),
          ...(body === undefined ? {} : { Origin: config.appOrigin, 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
    }

    const student = (await req('/auth/login', '', { email: 'attendee@example.test', password: DEMO_PASSWORD })).cookie;
    const vendor1 = (await req('/auth/login', '', { email: 'vendor@example.test', password: DEMO_PASSWORD })).cookie;
    const vendor2 = (await req('/auth/login', '', { email: 'vendor2@example.test', password: DEMO_PASSWORD })).cookie;
    const admin = (await req('/auth/login', '', { email: 'admin@example.test', password: DEMO_PASSWORD })).cookie;
    const student2 = (await req('/auth/register', '', {
      email: 'scanpayer2@example.test',
      displayName: 'Second Payer',
      password: DEMO_PASSWORD,
    })).cookie;

    // Fund both students with ₹1,000 each.
    assert.equal((await req('/wallet/topup', student, { requestId: randomUUID(), amountPaise: 100_000 })).status, 201);
    assert.equal((await req('/wallet/topup', student2, { requestId: randomUUID(), amountPaise: 100_000 })).status, 201);

    // Record baseline soundbox timestamp before payments.
    const baseline = await req('/vendor/soundbox/latest', vendor1);
    assert.equal(baseline.status, 200);
    const since = baseline.data.serverTime;

    // 1. Static stall QR can be fetched repeatedly (same code) and paid by multiple students.
    const s1 = await req('/vendor/payment-qr/static', vendor1, {});
    const s2 = await req('/vendor/payment-qr/static', vendor1, {});
    assert.equal(s1.status, 200);
    assert.equal(s1.data.code, s2.data.code);
    assert.match(s1.data.code, /^VND1:/);

    const pvStatic = await req('/wallet/pay/verify', student, { code: s1.data.code });
    assert.equal(pvStatic.status, 200);
    assert.equal(pvStatic.data.mode, 'static');
    assert.equal(pvStatic.data.lockedAmountPaise, null);

    const pStatic1 = await req('/wallet/pay/confirm', student, { requestId: randomUUID(), code: s1.data.code, amountPaise: 12_000 });
    const pStatic2 = await req('/wallet/pay/confirm', student2, { requestId: randomUUID(), code: s1.data.code, amountPaise: 8_000 });
    assert.equal(pStatic1.status, 201);
    assert.equal(pStatic2.status, 201);

    // 2. Dynamic order QR locks amount (ignores tampered client amount) and admits only 1 winner concurrently.
    const orderQr = await req('/vendor/payment-qr/order', vendor1, { amountPaise: 15_000, note: '2 Cold coffees' });
    assert.equal(orderQr.status, 201);
    const reqA = randomUUID();
    const [raceA, raceB] = await Promise.all([
      req('/wallet/pay/confirm', student, { requestId: reqA, code: orderQr.data.code, amountPaise: 100 }),
      req('/wallet/pay/confirm', student2, { requestId: randomUUID(), code: orderQr.data.code, amountPaise: 100 }),
    ]);
    const statuses = [raceA.status, raceB.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    const winner = raceA.status === 201 ? raceA : raceB;
    assert.equal(winner.data.amountPaise, 15_000); // Locked amount enforced!

    // 3. Idempotent replay of winner request returns 200 replayed:true without double debit.
    if (raceA.status === 201) {
      const replay = await req('/wallet/pay/confirm', student, { requestId: reqA, code: orderQr.data.code, amountPaise: 15_000 });
      assert.equal(replay.status, 200);
      assert.equal(replay.data.replayed, true);
    }

    // 4. Expired order QR rejected.
    const expQr = await req('/vendor/payment-qr/order', vendor1, { amountPaise: 5_000 });
    await pool.query("UPDATE vendor_payment_qrs SET created_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute' WHERE id = $1", [expQr.data.qrId]);
    assert.equal((await req('/wallet/pay/verify', student, { code: expQr.data.code })).status, 409);

    // 5. Soundbox poll sees all 3 payments for vendor1, and 0 for vendor2 (strict isolation).
    const poll1 = await req(`/vendor/soundbox/latest?since=${encodeURIComponent(since)}`, vendor1);
    const poll2 = await req(`/vendor/soundbox/latest?since=${encodeURIComponent(since)}`, vendor2);
    assert.equal(poll1.data.payments.length, 3);
    assert.equal(poll2.data.payments.length, 0);

    // 6. Admin Sales totals reflect 120 + 80 + 150 = ₹350 (35,000 paise).
    const sales = await req('/admin/sales', admin);
    assert.equal(sales.status, 200);
    assert.equal(sales.data.totalPaise, '35000');
    assert.equal(sales.data.count, 3);
  } finally {
    if (prior === undefined) delete process.env.ALLOW_DEMO_RESET;
    else process.env.ALLOW_DEMO_RESET = prior;
    await new Promise<void>(resolve => (server ? server.close(() => resolve()) : resolve()));
    await pool.end();
  }
});
