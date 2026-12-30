import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type pg from 'pg';
import { getConfig } from '../shared/config.ts';
import { createPool, transaction } from '../shared/db.ts';

export async function migrate(pool: pg.Pool) {
  const directory = new URL('../../db/migrations/', import.meta.url);
  const files = (await readdir(directory)).filter(f => /^\d+_.+\.sql$/.test(f)).sort();
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(78264211)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum char(64) NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const name of files) {
      const sql = await readFile(new URL(name, directory), 'utf8');
      const checksum = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
      const existing = await client.query('SELECT checksum FROM schema_migrations WHERE name=$1', [name]);
      if (existing.rowCount) {
        if (existing.rows[0].checksum !== checksum) throw new Error('Applied migration changed: ' + name);
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name,checksum) VALUES ($1,$2)', [name, checksum]);
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(getConfig());
  try { await migrate(pool); console.log('Migrations complete'); }
  finally { await pool.end(); }
}
