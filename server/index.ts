import { getConfig } from './shared/config.ts';
import { createPool } from './shared/db.ts';
import { createApp } from './app.ts';
import express from 'express';
import { fileURLToPath } from 'node:url';
const config = getConfig();
const pool = createPool(config);
pool.on('error', () => console.error('Idle database connection lost'));
const app = await createApp(pool,config);
// The built entry point serves the same client and API on one origin. No LAN/public binding.
app.use(express.static(fileURLToPath(new URL('../web/',import.meta.url)),{
  setHeaders:res=>{res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Content-Type-Options','nosniff');},
}));
app.use((_req,res)=>res.status(404).send('Not found.'));
const server = app.listen(config.port,'127.0.0.1', () => console.log('ATLAS listening on loopback port ' + config.port));
const stop = () => server.close(() => { void pool.end(); });
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
