import { getConfig } from '../dist/server/shared/config.js';
import { createPool } from '../dist/server/shared/db.js';
import { createApp } from '../dist/server/app.js';

let cachedAppPromise = null;

function getApp() {
  if (!cachedAppPromise) {
    const config = getConfig();
    const pool = createPool(config);
    pool.on('error', () => console.error('Idle database connection lost'));
    cachedAppPromise = createApp(pool, config).catch((err) => {
      cachedAppPromise = null;
      void pool.end().catch(() => {});
      throw err;
    });
  }
  return cachedAppPromise;
}

export default async function handler(req, res) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (err) {
    console.error(
      'ATLAS serverless API initialization failed:',
      err instanceof Error ? err.message : 'unknown error',
    );
    if (!res.headersSent) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(
        JSON.stringify({
          error: {
            code: 'SERVER_NOT_CONFIGURED',
            message: 'Backend environment is not configured yet.',
          },
        }),
      );
    }
  }
}
