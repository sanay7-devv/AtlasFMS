import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { CLUB, FEST, OTHER_CLUB, VENDOR, OTHER_VENDOR, DEMO_PASSWORD, seed } from '../../server/db/seed.ts';
import { hashToken } from '../../server/shared/security.ts';
import { resolveAndProvisionGoogleUser } from '../../server/modules/admin/google-allowlist.ts';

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

    // Admin Google allowlist API & role-gated provisioning tests (real PostgreSQL).
    assert.equal((await request('/admin/google-allowlist',{cookie:cookies.attendee})).status,403);
    assert.equal((await request('/admin/google-allowlist',{cookie:cookies.admin})).status,200);
    assert.equal((await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'bad@gmail.com',role:'organiser'}})).status,400);
    assert.equal((await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'bad@gmail.com',role:'vendor'}})).status,400);
    assert.equal((await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'bad@gmail.com',role:'admin'}})).status,400);

    // 1. Direct BITS Hyderabad student login creates isolated account & restores on repeat login.
    const bitsA1=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-a',email:'alice.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in',name:'Alice Demo'});
    assert.equal(bitsA1.ok,true);
    if(!bitsA1.ok)throw new Error('expected ok');
    assert.equal(bitsA1.role,'attendee');
    assert.equal(bitsA1.created,true);

    const bitsB=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-b',email:'bob.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in',name:'Bob Demo'});
    assert.equal(bitsB.ok,true);
    if(!bitsB.ok)throw new Error('expected ok');
    assert.notEqual(bitsA1.userId,bitsB.userId);

    const bitsA2=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-a',email:'alice.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in',name:'Alice Demo'});
    assert.equal(bitsA2.ok,true);
    if(!bitsA2.ok)throw new Error('expected ok');
    assert.equal(bitsA2.userId,bitsA1.userId);
    assert.equal(bitsA2.created,false);

    // 2. Concurrent first-time login creates exactly one user row.
    const [c1,c2]=await Promise.all([
      resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-race',email:'race.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in',name:'Race Student'}),
      resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-race',email:'race.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in',name:'Race Student'}),
    ]);
    assert.equal(c1.ok && c2.ok,true);
    if(c1.ok && c2.ok)assert.equal(c1.userId,c2.userId);

    // 3. Unlisted external Gmail and missing hd claim are denied.
    const deniedExternal=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-ext',email:'stranger@gmail.com',emailVerified:true,hd:'gmail.com'});
    assert.equal(deniedExternal.ok,false);
    const deniedSpoof=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-spoof',email:'spoof@hyderabad.bits-pilani.ac.in',emailVerified:true});
    assert.equal(deniedSpoof.ok,false);

    // 4. Allowlisted outsider, club organiser, and vendor accounts get exact roles & scopes.
    const addOutsider=await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'guest.reg@gmail.com',label:'Reg Guest',role:'outsider'}});
    assert.equal(addOutsider.status,201);
    const outsiderRes=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-out',email:'guest.reg@gmail.com',emailVerified:true,hd:'gmail.com',name:'Registered Guest'});
    assert.equal(outsiderRes.ok && outsiderRes.role==='outsider',true);

    const addClub=await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'rhythm.lead@gmail.com',label:'Club lead',role:'organiser',clubId:CLUB}});
    assert.equal(addClub.status,201);
    const clubRes=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-club',email:'rhythm.lead@gmail.com',emailVerified:true,hd:'gmail.com'});
    assert.equal(clubRes.ok && clubRes.role==='organiser',true);
    if(clubRes.ok){
      const m=(await pool.query('SELECT club_id FROM role_memberships WHERE user_id=$1',[clubRes.userId])).rows[0];
      assert.equal(m.club_id,CLUB);
    }

    const addVendor=await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'canteen@gmail.com',label:'Stall owner',role:'vendor',vendorId:VENDOR}});
    assert.equal(addVendor.status,201);
    const vendorRes=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-vendor',email:'canteen@gmail.com',emailVerified:true,hd:'gmail.com'});
    assert.equal(vendorRes.ok && vendorRes.role==='vendor',true);
    if(vendorRes.ok){
      const m=(await pool.query('SELECT vendor_id FROM role_memberships WHERE user_id=$1',[vendorRes.userId])).rows[0];
      assert.equal(m.vendor_id,VENDOR);
    }

    // 5. Blocked BITS account is denied even with valid hd claim; emailHint is masked (no raw email stored).
    const blockBits=await request('/admin/google-allowlist',{cookie:cookies.admin,body:{email:'alice.demo@hyderabad.bits-pilani.ac.in',label:'Blocked test',role:'attendee',isBlocked:true}});
    assert.equal(blockBits.status,201);
    const blockedItem=(await blockBits.json()).item;
    assert.equal(blockedItem.emailHint,'al***@hyderabad.bits-pilani.ac.in');
    const blockedAttempt=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-a',email:'alice.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in'});
    assert.equal(blockedAttempt.ok,false);

    // Raw Gmail is never stored in users or google_allowlist.
    const rawCount=(await pool.query("SELECT count(*)::int AS c FROM users WHERE email LIKE '%@gmail.com%' OR email LIKE '%@hyderabad.bits-pilani.ac.in%'")).rows[0].c;
    assert.equal(rawCount,0);

    // Admin can delete allowlist entries via DELETE.
    const delRes=await fetch(base+'/admin/google-allowlist/'+blockedItem.id,{method:'DELETE',headers:{Cookie:cookies.admin,Origin:config.appOrigin}});
    assert.equal(delRes.status,200);
    const restoredAlice=await resolveAndProvisionGoogleUser(pool,FEST,{sub:'sub-bits-a',email:'alice.demo@hyderabad.bits-pilani.ac.in',emailVerified:true,hd:'hyderabad.bits-pilani.ac.in'});
    assert.equal(restoredAlice.ok && restoredAlice.userId===bitsA1.userId,true);

    assert.equal((await request('/auth/logout',{body:{},cookie:cookies.admin})).status,200);
    assert.equal((await request('/auth/me',{cookie:cookies.admin})).status,401);
  }finally{
    if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));
    await pool.end();
    if(previous===undefined)delete process.env.ALLOW_DEMO_RESET;else process.env.ALLOW_DEMO_RESET=previous;
  }
});
