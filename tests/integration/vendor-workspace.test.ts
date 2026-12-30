import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { createApp } from '../../server/app.ts';
import { migrate } from '../../server/db/migrate.ts';
import { DEMO_PASSWORD, FEST, OTHER_VENDOR, VENDOR, seed } from '../../server/db/seed.ts';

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
  return res.setCookie.map(c => c.split(';')[0]).join('; ');
}

describe('vendor workspace PostgreSQL integration', () => {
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

  it('allows vendor to read/update own profile and enforces unique outlet name per fest', async () => {
    const vendorCookie = await loginAs(baseUrl, 'vendor@example.test');
    const studentCookie = await loginAs(baseUrl, 'attendee@example.test');

    const denied = await request(baseUrl, '/api/vendor/profile', { cookie: studentCookie });
    assert.equal(denied.status, 403);

    const getRes = await request(baseUrl, '/api/vendor/profile', { cookie: vendorCookie });
    assert.equal(getRes.status, 200);
    const initial = getRes.json.profile as Record<string, unknown>;
    assert.equal(initial.id, VENDOR);
    assert.equal(initial.name, 'Canteen Corner');

    const dupRes = await request(baseUrl, '/api/vendor/profile', {
      method: 'PATCH',
      cookie: vendorCookie,
      body: { name: 'Snack Studio' },
    });
    assert.equal(dupRes.status, 409);

    const invalidHours = await request(baseUrl, '/api/vendor/profile', {
      method: 'PATCH',
      cookie: vendorCookie,
      body: { openTime: '20:00', closeTime: '20:10' },
    });
    assert.equal(invalidHours.status, 400);

    const updateRes = await request(baseUrl, '/api/vendor/profile', {
      method: 'PATCH',
      cookie: vendorCookie,
      body: {
        name: 'Chai & Bites Corner',
        category: 'Street food',
        zone: 'Central Lawn · Row C',
        openTime: '09:30',
        closeTime: '22:30',
        contactPhone: '9000000001',
        description: 'Renamed outlet test',
      },
    });
    assert.equal(updateRes.status, 200);
    const updated = updateRes.json.profile as Record<string, unknown>;
    assert.equal(updated.name, 'Chai & Bites Corner');
    assert.equal(updated.category, 'Street food');
    assert.equal(updated.zone, 'Central Lawn · Row C');
  });

  it('supports menu CRUD, availability toggle, cross-vendor isolation, and audit logs', async () => {
    const vendorCookie = await loginAs(baseUrl, 'vendor@example.test');
    const listBefore = await request(baseUrl, '/api/vendor/items', { cookie: vendorCookie });
    assert.equal(listBefore.status, 200);
    const itemsBefore = listBefore.json.items as Record<string, unknown>[];
    assert.ok(itemsBefore.length >= 1);

    // Other vendor's seeded item must not be visible or editable by VENDOR.
    const otherItem = (
      await pool.query<{ id: string }>('SELECT id FROM vendor_items WHERE fest_id = $1 AND vendor_id = $2 LIMIT 1', [FEST, OTHER_VENDOR])
    ).rows[0]!;
    assert.equal(itemsBefore.some(i => i.id === otherItem.id), false);
    const crossPatch = await request(baseUrl, `/api/vendor/items/${otherItem.id}`, {
      method: 'PATCH',
      cookie: vendorCookie,
      body: { pricePaise: 500 },
    });
    assert.equal(crossPatch.status, 404);
    const crossDelete = await request(baseUrl, `/api/vendor/items/${otherItem.id}`, {
      method: 'DELETE',
      cookie: vendorCookie,
    });
    assert.equal(crossDelete.status, 404);

    // Create item.
    const createRes = await request(baseUrl, '/api/vendor/items', {
      method: 'POST',
      cookie: vendorCookie,
      body: { name: 'Mango lassi', pricePaise: 6500, category: 'cold-drinks', description: 'Chilled yoghurt blend' },
    });
    assert.equal(createRes.status, 201);
    const created = createRes.json.item as Record<string, unknown>;
    const createdId = String(created.id);
    assert.equal(created.pricePaise, 6500);
    assert.equal(created.available, true);

    // Update price and toggle availability.
    const editRes = await request(baseUrl, `/api/vendor/items/${createdId}`, {
      method: 'PATCH',
      cookie: vendorCookie,
      body: { name: 'Kesar mango lassi', pricePaise: 7000, available: false },
    });
    assert.equal(editRes.status, 200);
    const edited = editRes.json.item as Record<string, unknown>;
    assert.equal(edited.name, 'Kesar mango lassi');
    assert.equal(edited.pricePaise, 7000);
    assert.equal(edited.available, false);

    // Delete item.
    const delRes = await request(baseUrl, `/api/vendor/items/${createdId}`, {
      method: 'DELETE',
      cookie: vendorCookie,
    });
    assert.equal(delRes.status, 200);

    const actions = (
      await pool.query<{ action: string }>(
        `SELECT action FROM audit_events WHERE fest_id = $1 AND entity_type IN ('vendor', 'vendor_item') ORDER BY occurred_at ASC`,
        [FEST],
      )
    ).rows.map(r => r.action);
    assert.ok(actions.includes('vendor_profile_updated'));
    assert.ok(actions.includes('vendor_item_created'));
    assert.ok(actions.includes('vendor_item_updated'));
    assert.ok(actions.includes('vendor_item_deleted'));
  });
});
