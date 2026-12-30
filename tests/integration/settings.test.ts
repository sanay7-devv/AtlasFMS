import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { DEMO_PASSWORD, seed } from '../../server/db/seed.ts';

test('real PostgreSQL account settings, password policy, avatar validation, sessions and history', async () => {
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
    const app = await createApp(pool, config);
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = 'http://127.0.0.1:' + address.port + '/api';

    async function request(path: string, options: { body?: unknown; cookie?: string; userAgent?: string } = {}) {
      const headers: Record<string, string> = {};
      if (options.cookie) headers.Cookie = options.cookie;
      if (options.userAgent) headers['User-Agent'] = options.userAgent;
      if (options.body !== undefined) {
        headers['Content-Type'] = 'application/json';
        headers.Origin = config.appOrigin;
      }
      return fetch(base + path, {
        method: options.body === undefined ? 'GET' : 'POST',
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    }
    const cookieFor = (res: Response) => {
      const header = res.headers.get('set-cookie');
      assert.ok(header);
      return header.split(';')[0]!;
    };

    // Unauthenticated requests are rejected
    assert.equal((await request('/settings/sessions')).status, 401);
    assert.equal((await request('/settings/history')).status, 401);
    assert.equal((await request('/settings/profile', { body: { displayName: 'Nope' } })).status, 401);

    // Log in two separate sessions for attendee and one for admin
    const login1 = await request('/auth/login', {
      body: { email: 'attendee@example.test', password: DEMO_PASSWORD },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36',
    });
    assert.equal(login1.status, 200);
    const cookie1 = cookieFor(login1);

    const login2 = await request('/auth/login', {
      body: { email: 'attendee@example.test', password: DEMO_PASSWORD },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
    });
    assert.equal(login2.status, 200);
    const cookie2 = cookieFor(login2);

    const adminLogin = await request('/auth/login', {
      body: { email: 'admin@example.test', password: DEMO_PASSWORD },
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = cookieFor(adminLogin);

    // Profile update
    const badProfile = await request('/settings/profile', {
      cookie: cookie1,
      body: { displayName: '   ', bio: 'x' },
    });
    assert.equal(badProfile.status, 400);

    const updatedProfile = await request('/settings/profile', {
      cookie: cookie1,
      body: { displayName: 'Aarav Demo Updated', bio: 'Volunteering at Gate 1' },
    });
    assert.equal(updatedProfile.status, 200);
    const profileJson = await updatedProfile.json();
    assert.equal(profileJson.user.displayName, 'Aarav Demo Updated');
    assert.equal(profileJson.user.bio, 'Volunteering at Gate 1');

    // Avatar validation
    const svgAvatar = 'data:image/svg+xml;base64,' + Buffer.from('<svg></svg>').toString('base64');
    assert.equal((await request('/settings/avatar', { cookie: cookie1, body: { avatarDataUrl: svgAvatar } })).status, 400);

    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const validPng = 'data:image/png;base64,' + pngBytes.toString('base64');
    const avatarRes = await request('/settings/avatar', { cookie: cookie1, body: { avatarDataUrl: validPng } });
    assert.equal(avatarRes.status, 200);
    assert.equal((await avatarRes.json()).user.avatarDataUrl, validPng);

    // Sessions list never exposes token_hash
    const sessionsRes = await request('/settings/sessions', { cookie: cookie1 });
    assert.equal(sessionsRes.status, 200);
    const sessionsJson = await sessionsRes.json();
    assert.equal(sessionsJson.sessions.length, 2);
    assert.equal(sessionsJson.sessions[0].isCurrent, true);
    assert.equal(sessionsJson.sessions[0].deviceLabel, 'Chrome on Windows');
    assert.equal(sessionsJson.sessions[1].deviceLabel, 'Safari on iOS');
    assert.equal('token_hash' in sessionsJson.sessions[0], false);
    assert.equal('tokenHash' in sessionsJson.sessions[0], false);

    // Cross-user session revoke is denied (404)
    const otherSessionId = sessionsJson.sessions[1].id as string;
    const crossRevoke = await request(`/settings/sessions/${otherSessionId}/revoke`, { cookie: adminCookie, body: {} });
    assert.equal(crossRevoke.status, 404);

    // Password change validation
    assert.equal((await request('/settings/password', {
      cookie: cookie1,
      body: { currentPassword: 'WrongPassword!1', newPassword: 'NewStrong!2026', confirmPassword: 'NewStrong!2026' },
    })).status, 400);

    assert.equal((await request('/settings/password', {
      cookie: cookie1,
      body: { currentPassword: DEMO_PASSWORD, newPassword: 'weakpassword123', confirmPassword: 'weakpassword123' },
    })).status, 400);

    assert.equal((await request('/settings/password', {
      cookie: cookie1,
      body: { currentPassword: DEMO_PASSWORD, newPassword: 'NewStrong!2026', confirmPassword: 'Mismatch!2026' },
    })).status, 400);

    const changed = await request('/settings/password', {
      cookie: cookie1,
      body: { currentPassword: DEMO_PASSWORD, newPassword: 'NewStrong!2026', confirmPassword: 'NewStrong!2026', signOutOthers: true },
    });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).revokedOthers, 1);

    // Other session is now signed out, current stays valid
    assert.equal((await request('/auth/me', { cookie: cookie2 })).status, 401);
    assert.equal((await request('/auth/me', { cookie: cookie1 })).status, 200);

    // Old password fails, new password succeeds
    assert.equal((await request('/auth/login', { body: { email: 'attendee@example.test', password: DEMO_PASSWORD } })).status, 401);
    const relogin = await request('/auth/login', { body: { email: 'attendee@example.test', password: 'NewStrong!2026' } });
    assert.equal(relogin.status, 200);

    // Sign out of all active sessions
    const revokeAll = await request('/settings/sessions/revoke-all', { cookie: cookie1, body: {} });
    assert.equal(revokeAll.status, 200);
    assert.equal((await request('/auth/me', { cookie: cookie1 })).status, 401);

    // History records the user's actions after signing back in
    const backIn = await request('/auth/login', { body: { email: 'attendee@example.test', password: 'NewStrong!2026' } });
    assert.equal(backIn.status, 200);
    const historyRes = await request('/settings/history', { cookie: cookieFor(backIn) });
    assert.equal(historyRes.status, 200);
    const actions = (await historyRes.json()).items.map((i: { action: string }) => i.action);
    assert.ok(actions.includes('login'));
    assert.ok(actions.includes('profile_updated'));
    assert.ok(actions.includes('avatar_updated'));
    assert.ok(actions.includes('password_changed'));
    assert.ok(actions.includes('logout_all'));
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await pool.end();
    if (previous === undefined) delete process.env.ALLOW_DEMO_RESET; else process.env.ALLOW_DEMO_RESET = previous;
  }
});
