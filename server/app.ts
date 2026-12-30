import express, { type Request, type Response, type NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { OAuth2Client } from 'google-auth-library';
import { createHash, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { z } from 'zod';
import type { Config } from './shared/config.ts';
import { transaction } from './shared/db.ts';
import { canAccessScope, constantEqual, correctOrigin, hashPassword, hashToken, isSyntheticEmail,
  passwordPolicyError, randomToken, readCookie, summarizeDevice, validToken, verifyPassword, type Role } from './shared/security.ts';
import { FEST } from './db/seed.ts';
import { ApiError, forbidden, principal, parse, type Principal } from './shared/http.ts';
import { bookingRoutes } from './modules/club/bookings.ts';
import { walletRoutes } from './modules/student/wallet.ts';
import { attendanceRoutes } from './modules/attendance/attendance.ts';
import { eventRoutes } from './modules/events/events.ts';
import { announcementRoutes } from './modules/common/announcements.ts';
import { notificationRoutes } from './modules/common/notifications.ts';
import { adminReadRoutes } from './modules/admin/admin-pages.ts';
import { transferRoutes } from './modules/student/transfers.ts';
import { vendorPayRoutes } from './modules/vendor/vendor-pay.ts';
import { vendorWorkspaceRoutes } from './modules/vendor/vendor-workspace.ts';
import { settingsRoutes } from './modules/common/settings.ts';
import { fundsRoutes } from './modules/club/funds.ts';
import { googleAllowlistRoutes, resolveAndProvisionGoogleUser } from './modules/admin/google-allowlist.ts';

const accountColumns = `u.id, u.display_name AS "displayName", u.email, u.bio, u.avatar_data_url AS "avatarDataUrl", m.fest_id AS "festId",
  m.role, m.club_id AS "clubId", m.vendor_id AS "vendorId"`;
const accountJoin = 'JOIN role_memberships m ON m.user_id=u.id';
const email = z.string().trim().toLowerCase().refine(isSyntheticEmail, 'Use a fictional @example.test email');
const password = z.string().min(12).max(128);
const loginInput = z.object({ email, password }).strict();
const registerInput = loginInput.extend({
  displayName: z.string().trim().min(1).max(80),
  accountType: z.enum(['student', 'outsider']).optional(),
}).strict();
const uuid = z.string().uuid();
const SESSION = 'pearl_session';
const OAUTH = 'pearl_oauth';
const SESSION_MS = 8 * 60 * 60 * 1000;
const OAUTH_MS = 10 * 60 * 1000;
const cookieOptions = (config: Config) => ({ httpOnly: true, secure: config.secureCookies, sameSite: 'lax' as const, path: '/api' });
const noAuth = () => new ApiError(401, 'AUTH_REQUIRED', 'Please sign in.');
const limiter = (limit: number, windowMs: number) => rateLimit({
  limit, windowMs, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: { code: 'RATE_LIMIT', message: 'Too many requests. Try again later.' } },
});

export async function createApp(pool: pg.Pool, config: Config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.use('/api', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    next();
  });
  app.use('/api', limiter(300, 60_000));
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      // Require a matching browser Origin even on login and registration; no permissive CORS.
      if (!correctOrigin(req.get('origin'), config.appOrigin)) return next(forbidden());
      const len = req.get('content-length');
      const hasBody = Boolean(req.get('transfer-encoding') || (len && len !== '0'));
      if ((req.method !== 'DELETE' || hasBody) && !req.is('application/json')) return next(new ApiError(415, 'JSON_REQUIRED', 'Use application/json.'));
    }
    next();
  });
  app.use('/api/settings/avatar', express.json({ limit: '256kb' }));
  app.use('/api/reimbursements', express.json({ limit: '2mb' }));
  app.use('/api', express.json({ limit: '16kb' }));
  const dummyHash = await hashPassword(randomToken());
  const oauth = config.google ? new OAuth2Client(config.google.clientId, config.google.clientSecret, config.google.redirectUri) : null;
  async function startSession(req: Request, res: Response, userId: string, festId: string, previous?: string, auditLogin = true) {
    const token = randomToken();
    const deviceLabel = summarizeDevice(req.get('user-agent'));
    await transaction(pool, async client => {
      await client.query('DELETE FROM sessions WHERE expires_at <= now()');
      if (validToken(previous)) await client.query('DELETE FROM sessions WHERE token_hash=$1',[hashToken(previous)]);
      await client.query("INSERT INTO sessions(token_hash,user_id,device_label,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",
        [hashToken(token),userId,deviceLabel]);
      if (auditLogin) {
        await client.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'login','session',$2)",[festId,userId]);
      }
    });
    res.cookie(SESSION, token, { ...cookieOptions(config), maxAge: SESSION_MS });
  }
  async function authenticate(req: Request, res: Response, next: NextFunction) {
    const token = readCookie(req.headers.cookie,SESSION);
    if (!validToken(token)) throw noAuth();
    const tokenHash = hashToken(token);
    const result = await pool.query<Principal & { last_seen_at: Date }>(`SELECT ${accountColumns}, s.last_seen_at FROM sessions s JOIN users u ON u.id=s.user_id
      ${accountJoin} WHERE s.token_hash=$1 AND s.expires_at>now() AND u.disabled_at IS NULL`,[tokenHash]);
    const row = result.rows[0];
    if (!row) throw noAuth();
    const { last_seen_at: lastSeenAt, ...user } = row;
    if (Date.now() - new Date(lastSeenAt).getTime() >= 60_000) {
      await pool.query('UPDATE sessions SET last_seen_at=now() WHERE token_hash=$1', [tokenHash]);
    }
    res.locals.principal = user;
    res.locals.sessionTokenHash = tokenHash;
    next();
  }
  function allow(...roles: Role[]) {
    return (_req: Request, res: Response, next: NextFunction) => roles.includes(principal(res).role) ? next() : next(forbidden());
  }

  app.get('/api/health', async (_req,res) => { await pool.query('SELECT 1'); res.json({ status: 'ok' }); });
  app.get('/api/auth/options', (_req,res) => res.json({ googleEnabled: Boolean(oauth) }));
  app.post('/api/auth/register', limiter(8, 15*60_000), async (req,res) => {
    const input = parse(registerInput,req.body);
    const policyIssue = passwordPolicyError(input.password);
    if (policyIssue) throw new ApiError(400,'WEAK_PASSWORD',policyIssue);
    const id = randomUUID();
    const encoded = await hashPassword(input.password);
    try {
      await transaction(pool, async client => {
        await client.query('INSERT INTO users(id,email,display_name) VALUES($1,$2,$3)',[id,input.email,input.displayName]);
        await client.query("INSERT INTO identities(user_id,provider,subject,password_hash) VALUES($1,'password',$2,$3)",[id,input.email,encoded]);
        const role = input.accountType === 'outsider' ? 'outsider' : 'attendee';
        await client.query("INSERT INTO role_memberships(user_id,fest_id,role) VALUES($1,$2,$3)",[id,FEST,role]);
        await client.query("INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'register','user',$2)",[FEST,id]);
      });
    } catch (error) {
      if (typeof error === 'object' && error && 'code' in error && error.code === '23505')
        throw new ApiError(409,'ACCOUNT_EXISTS','Unable to register this demo account.');
      throw error;
    }
    await startSession(req,res,id,FEST,readCookie(req.headers.cookie,SESSION),false);
    res.status(201).json({ ok: true });
  });
  app.post('/api/auth/login', limiter(30,15*60_000), async (req,res) => {
    const input = parse(loginInput,req.body);
    const result = await pool.query<Principal & { password_hash: string }>(
      `SELECT ${accountColumns}, i.password_hash FROM identities i JOIN users u ON u.id=i.user_id
      ${accountJoin} WHERE i.provider='password' AND i.subject=$1 AND u.disabled_at IS NULL`,[input.email]);
    const row = result.rows[0];
    const valid = await verifyPassword(input.password,row?.password_hash ?? dummyHash);
    if (!valid || !row) throw new ApiError(401,'INVALID_CREDENTIALS','Email or password is incorrect.');
    await startSession(req,res,row.id,row.festId,readCookie(req.headers.cookie,SESSION),true);
    res.json({ ok: true });
  });
  app.post('/api/auth/logout', async (req,res) => {
    const token = readCookie(req.headers.cookie,SESSION);
    if (validToken(token)) {
      const deleted = await pool.query<{ user_id: string; fest_id: string }>(
        `DELETE FROM sessions s
         USING role_memberships m
         WHERE s.token_hash=$1 AND m.user_id=s.user_id
         RETURNING s.user_id, m.fest_id`,
        [hashToken(token)],
      );
      if (deleted.rows[0]) {
        await pool.query(
          "INSERT INTO audit_events(fest_id,actor_id,action,entity_type,entity_id) VALUES($1,$2,'logout','session',$2)",
          [deleted.rows[0].fest_id, deleted.rows[0].user_id],
        );
      }
    }
    res.clearCookie(SESSION,cookieOptions(config));
    res.json({ ok: true });
  });
  app.get('/api/auth/me', authenticate, (_req,res) => res.json({ user: principal(res) }));

  app.get('/api/auth/google/start', limiter(12,15*60_000), async (_req,res) => {
    if (!oauth || !config.google) throw new ApiError(503,'GOOGLE_DISABLED','Google demo sign-in has not been configured.');
    const state = randomToken(), verifier = randomToken(), nonce = randomToken();
    await transaction(pool, async client => {
      await client.query('DELETE FROM oauth_states WHERE expires_at<=now()');
      await client.query("INSERT INTO oauth_states(state_hash,verifier,nonce,expires_at) VALUES($1,$2,$3,now()+interval '10 minutes')",
        [hashToken(state),verifier,nonce]);
    });
    res.cookie(OAUTH,state,{ ...cookieOptions(config), maxAge: OAUTH_MS });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: config.google.clientId, redirect_uri: config.google.redirectUri,
      response_type: 'code', scope: 'openid email profile', state, nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256', prompt: 'select_account',
    }).toString();
    res.redirect(url.toString());
  });
  app.get('/api/auth/google/callback', limiter(12,15*60_000), async (req,res) => {
    const fail = () => res.redirect(config.appOrigin + '/?auth=google-failed');
    const deny = () => res.redirect(config.appOrigin + '/?auth=google-denied');
    if (!oauth || !config.google) return fail();
    try {
      const state = req.query.state, code = req.query.code;
      const cookie = readCookie(req.headers.cookie,OAUTH);
      res.clearCookie(OAUTH,cookieOptions(config));
      if (!validToken(state) || !validToken(cookie) || !constantEqual(state,cookie) ||
          typeof code !== 'string' || code.length > 4096) return fail();
      const result = await pool.query<{ verifier: string; nonce: string }>(
        'DELETE FROM oauth_states WHERE state_hash=$1 AND expires_at>now() RETURNING verifier,nonce',[hashToken(state)]);
      const flow = result.rows[0];
      if (!flow) return fail();
      const { tokens } = await oauth.getToken({ code, codeVerifier: flow.verifier, redirect_uri: config.google.redirectUri });
      if (!tokens.id_token) return fail();
      const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: config.google.clientId });
      const payload = ticket.getPayload() as (ReturnType<typeof ticket.getPayload> & {
        nonce?: string;
        email?: string;
        email_verified?: boolean;
        hd?: string;
        name?: string;
      }) | undefined;
      if (!payload || !payload.sub || payload.nonce !== flow.nonce ||
          payload.email_verified !== true || typeof payload.email !== 'string') return fail();
      const resolved = await resolveAndProvisionGoogleUser(
        pool,
        FEST,
        {
          sub: payload.sub,
          email: payload.email,
          emailVerified: payload.email_verified,
          hd: payload.hd,
          name: payload.name,
        },
        config.google.subject,
      );
      if (!resolved.ok) return deny();
      await startSession(req,res,resolved.userId,resolved.festId,readCookie(req.headers.cookie,SESSION),true);
      return res.redirect(config.appOrigin + '/');
    } catch { return fail(); } // Never log OAuth code, token, email, subject or provider response.
  });

  app.get('/api/workspace', authenticate, async (_req,res) => {
    const user = principal(res);
    const fest = await pool.query('SELECT id,name,starts_at,ends_at,closed_at,entry_paused_at FROM fests WHERE id=$1',[user.festId]);
    res.json({ fest: fest.rows[0], role: user.role });
  });
  app.get('/api/clubs/:id', authenticate, allow('admin','organiser'), async (req,res) => {
    const id = parse(uuid,req.params.id), user = principal(res);
    if (!canAccessScope(user,'club',id)) throw forbidden();
    const result = await pool.query('SELECT id,name FROM clubs WHERE id=$1 AND fest_id=$2',[id,user.festId]);
    if (!result.rows[0]) throw new ApiError(404,'NOT_FOUND','Club not found.');
    res.json({ club: result.rows[0] });
  });
  app.get('/api/vendors/:id', authenticate, allow('admin','vendor'), async (req,res) => {
    const id = parse(uuid,req.params.id), user = principal(res);
    if (!canAccessScope(user,'vendor',id)) throw forbidden();
    const result = await pool.query('SELECT id,name FROM vendors WHERE id=$1 AND fest_id=$2',[id,user.festId]);
    if (!result.rows[0]) throw new ApiError(404,'NOT_FOUND','Vendor not found.');
    res.json({ vendor: result.rows[0] });
  });
  app.get('/api/admin/people', authenticate, allow('admin'), async (_req,res) => {
    const result = await pool.query(`SELECT u.id,u.display_name AS "displayName",m.role FROM users u ${accountJoin}
      WHERE m.fest_id=$1 AND u.disabled_at IS NULL ORDER BY m.role,u.display_name LIMIT 100`,[principal(res).festId]);
    res.json({ users: result.rows });
  });
  app.use('/api',bookingRoutes(pool,authenticate,allow));
  app.use('/api',walletRoutes(pool,authenticate,allow,config.couponKey));
  app.use('/api',attendanceRoutes(pool,authenticate,allow,config.couponKey));
  app.use('/api',eventRoutes(pool,authenticate,allow,config.couponKey));
  app.use('/api',announcementRoutes(pool,authenticate,allow));
  app.use('/api',notificationRoutes(pool,authenticate));
  app.use('/api',adminReadRoutes(pool,authenticate,allow));
  app.use('/api',transferRoutes(pool,authenticate,allow,config.couponKey));
  app.use('/api',vendorPayRoutes(pool,authenticate,allow,config.couponKey));
  app.use('/api',vendorWorkspaceRoutes(pool,authenticate,allow));
  app.use('/api',fundsRoutes(pool,authenticate,allow));
  app.use('/api',googleAllowlistRoutes(pool,authenticate,allow));
  app.use('/api',settingsRoutes(pool,authenticate,res => res.clearCookie(SESSION,cookieOptions(config))));
  app.use('/api', (_req,res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } }));
  app.use((error: unknown,_req: Request,res: Response,_next: NextFunction) => {
    if (error instanceof ApiError) { res.status(error.status).json({ error: { code: error.code, message: error.message } }); return; }
    if (error instanceof SyntaxError && 'status' in error && error.status === 400) {
      res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Invalid JSON.' } }); return;
    }
    if (typeof error === 'object' && error && 'status' in error && error.status === 413) {
      res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Request too large.' } }); return;
    }
    console.error('API request failed'); // No query parameters, tokens, personal data, or raw errors.
    res.status(503).json({ error: { code: 'UNAVAILABLE', message: 'Service unavailable. Please retry.' } });
  });
  return app;
}


