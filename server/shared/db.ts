import pg from 'pg';
import type { Config } from './config.ts';
export function createPool(config: Pick<Config, 'databaseUrl' | 'databaseTls'>) {
  // Explicit SSL configuration, never silently disable verification.
  const url = new URL(config.databaseUrl);
  if (config.databaseTls) {
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert']) url.searchParams.delete(key);
  }
  return new pg.Pool({
    connectionString: url.toString(),
    ...(config.databaseTls ? { ssl: { rejectUnauthorized: true } } : {}),
    max: 10, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000,
    statement_timeout: 10000, application_name: 'atlas',
  });
}
export async function transaction<T>(pool: pg.Pool, run: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let destroy = false;
  try {
    await client.query('BEGIN');
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { destroy = true; }
    throw error;
  } finally {
    client.release(destroy);
  }
}
