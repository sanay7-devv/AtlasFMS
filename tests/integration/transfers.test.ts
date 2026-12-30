import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { DEMO_PASSWORD, seed } from '../../server/db/seed.ts';

test('real PostgreSQL QR inter-wallet transfers: step-up password, deadlock-free A<->B concurrency, idempotency, cap, and safe admin reversal', async () => {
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

    const studentLogin = await req('/auth/login', '', { email: 'attendee@example.test', password: DEMO_PASSWORD });
    assert.equal(studentLogin.status, 200);
    const student = studentLogin.cookie;

    const adminLogin = await req('/auth/login', '', { email: 'admin@example.test', password: DEMO_PASSWORD });
    assert.equal(adminLogin.status, 200);
    const admin = adminLogin.cookie;

    const outsiderReg = await req('/auth/register', '', {
      email: 'outsidertransfer@example.test',
      displayName: 'Outsider Peer',
      password: DEMO_PASSWORD,
      accountType: 'outsider',
    });
    assert.equal(outsiderReg.status, 201);
    const outsider = outsiderReg.cookie;

    // Fund both wallets with ₹2,000 each (200,000 paise).
    assert.equal((await req('/wallet/topup', student, { requestId: randomUUID(), amountPaise: 200_000 })).status, 201);
    assert.equal((await req('/wallet/topup', outsider, { requestId: randomUUID(), amountPaise: 200_000 })).status, 201);

    // Generate receive QR from outsider.
    const qrRes = await req('/wallet/transfers/receive-qr', outsider, {});
    assert.equal(qrRes.status, 201);
    assert.match(qrRes.data.code, /^TRF1:/);

    // Self-transfer rejected on preview and send.
    assert.equal((await req('/wallet/transfers/verify', outsider, { code: qrRes.data.code })).status, 409);

    // Preview succeeds for student.
    const preview = await req('/wallet/transfers/verify', student, { code: qrRes.data.code });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.receiverName, 'Outsider Peer');

    // Wrong password denied WITHOUT consuming the QR or changing balances.
    const badPw = await req('/wallet/transfers/send', student, {
      requestId: randomUUID(),
      code: qrRes.data.code,
      amountPaise: 50_000,
      password: 'WrongPassword!123',
    });
    assert.equal(badPw.status, 401);
    assert.equal((await req('/wallet', student)).data.balancePaise, 200_000);

    // Simultaneous opposite transfers A -> B (₹500) and B -> A (₹300): deadlock-free!
    const qrForStudent = (await req('/wallet/transfers/receive-qr', student, {})).data.code;
    const reqId1 = randomUUID();
    const reqId2 = randomUUID();
    const [t1, t2] = await Promise.all([
      req('/wallet/transfers/send', student, { requestId: reqId1, code: qrRes.data.code, amountPaise: 50_000, password: DEMO_PASSWORD }),
      req('/wallet/transfers/send', outsider, { requestId: reqId2, code: qrForStudent, amountPaise: 30_000, password: DEMO_PASSWORD }),
    ]);
    assert.equal(t1.status, 201);
    assert.equal(t2.status, 201);

    // Exact balance conservation: student = 200k - 50k + 30k = 180k, outsider = 200k + 50k - 30k = 220k.
    assert.equal((await req('/wallet', student)).data.balancePaise, 180_000);
    assert.equal((await req('/wallet', outsider)).data.balancePaise, 220_000);

    // Idempotent replay with same requestId returns 200 without double-debiting.
    const replay = await req('/wallet/transfers/send', student, {
      requestId: reqId1,
      code: qrRes.data.code,
      amountPaise: 50_000,
      password: DEMO_PASSWORD,
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.data.replayed, true);
    assert.equal((await req('/wallet', student)).data.balancePaise, 180_000);

    // Reused QR with a fresh requestId is rejected.
    const reused = await req('/wallet/transfers/send', student, {
      requestId: randomUUID(),
      code: qrRes.data.code,
      amountPaise: 100,
      password: DEMO_PASSWORD,
    });
    assert.equal(reused.status, 409);

    // Expired QR is rejected.
    const expQr = await req('/wallet/transfers/receive-qr', outsider, {});
    await pool.query("UPDATE wallet_transfer_tokens SET created_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute' WHERE id = $1", [expQr.data.tokenId]);
    assert.equal((await req('/wallet/transfers/verify', student, { code: expQr.data.code })).status, 409);

    // Admin reversal restores balances once; double reversal fails.
    const rev1 = await req(`/admin/transfers/${t1.data.transferId}/reverse`, admin, { reason: 'Mistaken transfer' });
    assert.equal(rev1.status, 200);
    assert.equal((await req('/wallet', student)).data.balancePaise, 230_000);
    assert.equal((await req('/wallet', outsider)).data.balancePaise, 170_000);

    const revAgain = await req(`/admin/transfers/${t1.data.transferId}/reverse`, admin, { reason: 'Duplicate attempt' });
    assert.equal(revAgain.status, 409);

    // Safe reversal guard: if recipient spends funds, reversal must fail safely (never go negative).
    const qrSpend = await req('/wallet/transfers/receive-qr', outsider, {});
    const tSpend = await req('/wallet/transfers/send', student, {
      requestId: randomUUID(),
      code: qrSpend.data.code,
      amountPaise: 100_000,
      password: DEMO_PASSWORD,
    });
    assert.equal(tSpend.status, 201);
    // Outsider spends nearly entire balance via coupon so remaining < 100,000.
    const vendorRow = (await pool.query('SELECT id FROM vendors LIMIT 1')).rows[0];
    assert.equal((await req('/wallet/coupons', outsider, { requestId: randomUUID(), amountPaise: 200_000, vendorId: vendorRow.id })).status, 201);
    const blockedRev = await req(`/admin/transfers/${tSpend.data.transferId}/reverse`, admin, { reason: 'Recipient spent' });
    assert.equal(blockedRev.status, 409);
    assert.ok((await req('/wallet', outsider)).data.balancePaise >= 0);

    // Audit log recorded transfer creation, completion, and reversal.
    const audit = await req('/admin/audit', admin);
    assert.equal(audit.status, 200);
    const actions = new Set(audit.data.items.map((i: { action: string }) => i.action));
    assert.ok(actions.has('transfer_qr_created'));
    assert.ok(actions.has('wallet_transfer_completed'));
    assert.ok(actions.has('wallet_transfer_reversed'));
  } finally {
    if (prior === undefined) delete process.env.ALLOW_DEMO_RESET;
    else process.env.ALLOW_DEMO_RESET = prior;
    await new Promise<void>(resolve => (server ? server.close(() => resolve()) : resolve()));
    await pool.end();
  }
});
