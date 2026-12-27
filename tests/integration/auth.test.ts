import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/db.ts';
import { getConfig } from '../../server/config.ts';
import { migrate } from '../../server/migrate.ts';
import { CLUB, OTHER_CLUB, VENDOR, OTHER_VENDOR, DEMO_PASSWORD, seed } from '../../server/seed.ts';
import { hashToken } from '../../server/security.ts';

test('real PostgreSQL migrations, seed, auth, sessions, origin and scope enforcement', async () => {
  const testUrl=process.env.TEST_DATABASE_URL;
  assert.ok(testUrl,'TEST_DATABASE_URL required; must point to a disposable pearlops_test database');
  assert.equal(new URL(testUrl).pathname,'/pearlops_test');
  const config=getConfig({DATABASE_URL:testUrl,APP_ORIGIN:'http://localhost:5173',NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS});
  const pool=createPool(config);
  let server: ReturnType<Awaited<ReturnType<typeof createApp>>['listen']>|undefined;
  const previous=process.env.ALLOW_DEMO_RESET;
  try {
    const database=await pool.query('SELECT current_database() AS name');
    assert.equal(database.rows[0].name,'pearlops_test');
    await migrate(pool);await migrate(pool);
    process.env.ALLOW_DEMO_RESET='1';
    await seed(pool,{reset:true});await seed(pool);
    const app=await createApp(pool,config);
    server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    const address=server.address();
    assert.ok(address&&typeof address!=='string');
    const base='http://127.0.0.1:'+address.port+'/api';
    async function request(path:string, options:{body?:unknown;cookie?:string;origin?:string|null}={}) {
      const headers:Record<string,string>={};
      if(options.cookie)headers.Cookie=options.cookie;
      if(options.body!==undefined){headers['Content-Type']='application/json';if(options.origin!==null)headers.Origin=options.origin??config.appOrigin;}
      return fetch(base+path,{method:options.body===undefined?'GET':'POST',headers,body:options.body===undefined?undefined:JSON.stringify(options.body),redirect:'manual'});
    }
    const cookieFor=(response:Response)=>{
      const header=response.headers.get('set-cookie');
      assert.ok(header);
      assert.match(header,/HttpOnly/i);assert.match(header,/SameSite=Lax/i);
      return header.split(';')[0]!;
    };
    assert.equal((await request('/health')).status,200);
    assert.equal((await request('/auth/me')).status,401);
    assert.equal((await request('/admin/people')).status,401);
    assert.equal((await request('/auth/login',{body:{email:'attendee@example.test',password:DEMO_PASSWORD},origin:null})).status,403);
    assert.equal((await request('/auth/login',{body:{email:'attendee@example.test',password:DEMO_PASSWORD},origin:'https://evil.test'})).status,403);
    assert.equal((await request('/auth/login',{body:{email:'attendee@example.test',password:'invalid-password'}})).status,401);
    assert.equal((await request('/auth/google/start')).status,503);
    const cookies:Record<string,string>={};
    for(const role of ['attendee','organiser','vendor','gate','admin']){
      const login=await request('/auth/login',{body:{email:role+'@example.test',password:DEMO_PASSWORD}});
      assert.equal(login.status,200,role);
      cookies[role]=cookieFor(login);
      const me=await request('/auth/me',{cookie:cookies[role]});
      assert.equal(me.status,200);
      assert.equal((await me.json()).user.role,role);
      assert.equal((await request('/admin/people',{cookie:cookies[role]})).status,role==='admin'?200:403);
    }
    assert.equal((await request('/clubs/'+CLUB,{cookie:cookies.organiser})).status,200);
    assert.equal((await request('/clubs/'+OTHER_CLUB,{cookie:cookies.organiser})).status,403);
    assert.equal((await request('/vendors/'+VENDOR,{cookie:cookies.vendor})).status,200);
    assert.equal((await request('/vendors/'+OTHER_VENDOR,{cookie:cookies.vendor})).status,403);
    assert.equal((await request('/clubs/'+CLUB,{cookie:cookies.attendee})).status,403);
    assert.equal((await request('/vendors/'+VENDOR,{cookie:cookies.gate})).status,403);
    assert.equal((await request('/auth/register',{body:{email:'new@example.test',displayName:'Demo New',password:DEMO_PASSWORD,role:'admin'}})).status,400);
    assert.equal((await request('/auth/register',{body:{email:'real@gmail.com',displayName:'Demo New',password:DEMO_PASSWORD}})).status,400);
    const registered=await request('/auth/register',{body:{email:'new@example.test',displayName:'Demo New',password:DEMO_PASSWORD}});
    assert.equal(registered.status,201);
    const attendeeCookie=cookieFor(registered);
    assert.equal((await (await request('/auth/me',{cookie:attendeeCookie})).json()).user.role,'attendee');
    assert.equal((await request('/admin/people',{cookie:attendeeCookie})).status,403);
    const token=attendeeCookie.split('=')[1]!;
    const stored=await pool.query('SELECT token_hash FROM sessions WHERE token_hash=$1',[hashToken(token)]);
    assert.equal(stored.rowCount,1);assert.notEqual(stored.rows[0].token_hash,token);
    await pool.query("UPDATE sessions SET created_at=now()-interval '10 hours',expires_at=now()-interval '1 hour' WHERE token_hash=$1",[hashToken(token)]);
    assert.equal((await request('/auth/me',{cookie:attendeeCookie})).status,401);
    assert.equal((await request('/auth/logout',{body:{},cookie:cookies.admin})).status,200);
    assert.equal((await request('/auth/me',{cookie:cookies.admin})).status,401);
  }finally{
    if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));
    await pool.end();
    if(previous===undefined)delete process.env.ALLOW_DEMO_RESET;else process.env.ALLOW_DEMO_RESET=previous;
  }
});
