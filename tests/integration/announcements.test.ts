import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { createApp } from '../../server/app.ts';
import { migrate } from '../../server/db/migrate.ts';
import { DEMO_PASSWORD, FEST, seed } from '../../server/db/seed.ts';

const origin = 'http://localhost:5173';

function request(
  baseUrl: string,
  path: string,
  opts: { method?: string; cookie?: string; body?: unknown } = {},
): Promise<{ status: number; json: Record<string, unknown>; setCookie: string[] }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const data = opts.body === undefined ? undefined : JSON.stringify(opts.body);
    const req = http.request(
      url,
      {
        method: opts.method ?? (data ? 'POST' : 'GET'),
        headers: {
          ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          ...(opts.method && opts.method !== 'GET' ? { Origin: origin } : {}),
          ...(data ? { Origin: origin } : {}),
          ...(opts.cookie ? { Cookie: opts.cookie } : {}),
        },
      },
      res => {
        const chunks: Buffer[] = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode ?? 0,
            json: text ? (JSON.parse(text) as Record<string, unknown>) : {},
            setCookie: res.headers['set-cookie'] ?? [],
          });
        });
      },
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function loginAs(baseUrl: string, email: string): Promise<string> {
  const res = await request(baseUrl, '/api/auth/login', {
    body: { email, password: DEMO_PASSWORD },
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const cookie = res.setCookie.map(c => c.split(';')[0]).join('; ');
  assert.ok(cookie.includes('pearl_session='));
  return cookie;
}

describe('announcements PostgreSQL integration', () => {
  const testUrl = process.env.TEST_DATABASE_URL;
  assert.ok(testUrl, 'TEST_DATABASE_URL required; must point to a disposable pearlops_test database');
  assert.equal(new URL(testUrl).pathname, '/pearlops_test');
  const config = getConfig({
    DATABASE_URL: testUrl,
    APP_ORIGIN: origin,
    NODE_ENV: 'test',
    DATABASE_TLS: process.env.DATABASE_TLS,
  });
  const pool = createPool(config);
  const previousReset = process.env.ALLOW_DEMO_RESET;
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    await migrate(pool);
    process.env.ALLOW_DEMO_RESET = '1';
    await seed(pool, { reset: true, festDays: 5 });
    const app = await createApp(pool, config);
    server = http.createServer(app);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    process.env.ALLOW_DEMO_RESET = previousReset;
    if (server) await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
  });

  it('enforces auth, role targeting, draft visibility, edit, pin, hide, delete, bell, and audit trail', async () => {
    // Unauthenticated
    assert.equal((await request(baseUrl, '/api/announcements')).status, 401);
    assert.equal((await request(baseUrl, '/api/admin/announcements')).status, 401);

    const adminCookie = await loginAs(baseUrl, 'admin@example.test');
    const studentCookie = await loginAs(baseUrl, 'attendee@example.test');
    const vendorCookie = await loginAs(baseUrl, 'vendor@example.test');
    const gateCookie = await loginAs(baseUrl, 'gate@example.test');
    const clubCookie = await loginAs(baseUrl, 'organiser@example.test');

    // Non-admins blocked from admin endpoints
    for (const cookie of [studentCookie, vendorCookie, gateCookie, clubCookie]) {
      assert.equal((await request(baseUrl, '/api/admin/announcements', { cookie })).status, 403);
      const createRes = await request(baseUrl, '/api/admin/announcements', {
        method: 'POST',
        cookie,
        body: { tag: 'Hack', title: 'Should fail now', body: 'Non-admin cannot create notices.' },
      });
      assert.equal(createRes.status, 403);
    }

    // Club organiser is excluded from announcements feed
    assert.equal((await request(baseUrl, '/api/announcements', { cookie: clubCookie })).status, 403);

    // Seeded draft is visible to admin, hidden from student
    const adminSeeded = await request(baseUrl, '/api/admin/announcements', { cookie: adminCookie });
    assert.equal(adminSeeded.status, 200);
    const adminList = adminSeeded.json.announcements as { id: string; published: boolean }[];
    assert.equal(adminList.length, 4);
    assert.equal(adminList.filter(a => !a.published).length, 1);

    // Admin creates a vendor-only warning notice
    const createdVendor = await request(baseUrl, '/api/admin/announcements', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        tag: 'Power',
        title: 'Stall power check at 5 PM',
        body: 'Vendors in Zone B please pause fryers briefly during the generator switch.',
        tone: 'warning',
        targetRoles: ['vendor'],
        targetPage: 'scan',
        pinned: true,
        published: true,
      },
    });
    assert.equal(createdVendor.status, 201);
    const vendorNoticeId = createdVendor.json.id as string;

    // Vendor sees it pinned first AND in notification bell; student and gate do not
    const vendorFeed = await request(baseUrl, '/api/announcements', { cookie: vendorCookie });
    assert.equal(vendorFeed.status, 200);
    const vItems = vendorFeed.json.announcements as { id: string; pinned: boolean }[];
    assert.equal(vItems[0]?.id, vendorNoticeId);
    assert.equal(vItems[0]?.pinned, true);

    const vendorBell = await request(baseUrl, '/api/notifications', { cookie: vendorCookie });
    assert.equal(vendorBell.status, 200);
    const bellItems = vendorBell.json.items as { id: string; targetPage: string }[];
    assert.ok(bellItems.some(i => i.id === `announcement-${vendorNoticeId}` && i.targetPage === 'announcements'));

    const studentFeed = await request(baseUrl, '/api/announcements', { cookie: studentCookie });
    assert.ok(!(studentFeed.json.announcements as { id: string }[]).some(i => i.id === vendorNoticeId));
    const gateFeed = await request(baseUrl, '/api/announcements', { cookie: gateCookie });
    assert.ok(!(gateFeed.json.announcements as { id: string }[]).some(i => i.id === vendorNoticeId));

    // Admin edits + hides it
    const updated = await request(baseUrl, `/api/admin/announcements/${vendorNoticeId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { title: 'Stall power check moved to 6 PM' },
    });
    assert.equal(updated.status, 200);

    const hidden = await request(baseUrl, `/api/admin/announcements/${vendorNoticeId}`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { published: false },
    });
    assert.equal(hidden.status, 200);
    const vendorAfterHide = await request(baseUrl, '/api/announcements', { cookie: vendorCookie });
    assert.ok(!(vendorAfterHide.json.announcements as { id: string }[]).some(i => i.id === vendorNoticeId));

    // Admin deletes it
    const deleted = await request(baseUrl, `/api/admin/announcements/${vendorNoticeId}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(deleted.status, 200);

    // Audit trail recorded create, update, hide, delete
    const audit = await pool.query<{ action: string }>(
      `SELECT action FROM audit_events
       WHERE fest_id = $1 AND entity_type = 'announcement' AND entity_id = $2
       ORDER BY id ASC`,
      [FEST, vendorNoticeId],
    );
    assert.deepEqual(
      audit.rows.map(r => r.action),
      ['announcement_created', 'announcement_updated', 'announcement_hidden', 'announcement_deleted'],
    );
  });
});
