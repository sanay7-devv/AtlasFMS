export function getConfig(env: NodeJS.ProcessEnv = process.env) {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const appOrigin = env.APP_ORIGIN ?? 'http://localhost:5173';
  const originError = 'APP_ORIGIN must be one exact HTTP(S) origin without a trailing slash or comma-separated list';
  let origin: URL;
  try { origin = new URL(appOrigin); }
  catch { throw new Error(originError); }
  if (origin.origin !== appOrigin || !['http:', 'https:'].includes(origin.protocol))
    throw new Error(originError);
  if (env.NODE_ENV === 'production' && origin.protocol !== 'https:')
    throw new Error('Production APP_ORIGIN must use HTTPS');
  const port = Number(env.PORT ?? 3001);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const oauthValues = [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_TEST_SUBJECT, env.GOOGLE_REDIRECT_URI];
  if (oauthValues.some(Boolean) && !oauthValues.every(Boolean)) throw new Error('Google configuration is incomplete');
  const google = oauthValues.every(Boolean) ? {
    clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!,
    subject: env.GOOGLE_TEST_SUBJECT!, redirectUri: env.GOOGLE_REDIRECT_URI!,
  } : null;
  if (google && google.redirectUri !== appOrigin + '/api/auth/google/callback')
    throw new Error('Google redirect URI must match APP_ORIGIN plus /api/auth/google/callback');
  const rawKey=env.COUPON_TOKEN_KEY;
  if(rawKey&&!/^[0-9a-fA-F]{64}$/.test(rawKey))throw new Error('COUPON_TOKEN_KEY must be a 32-byte hex key');
  const couponKey=rawKey?Buffer.from(rawKey,'hex'):null;
  return { databaseUrl, appOrigin, port, google, couponKey, secureCookies: origin.protocol === 'https:',
    databaseTls: env.DATABASE_TLS === '1', trustProxy: env.TRUST_PROXY === '1' };
}
export type Config = ReturnType<typeof getConfig>;

