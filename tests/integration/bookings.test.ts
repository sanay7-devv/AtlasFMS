import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { seed, FEST, OTHER_CLUB, demoVenues, DEMO_PASSWORD } from '../../server/db/seed.ts';
import { hashPassword } from '../../server/shared/security.ts';

test('real PostgreSQL scoped venue requests, decisions, history, audit, lock and interval invariants',async()=>{
  const url=process.env.TEST_DATABASE_URL;
  assert.ok(url,'Use disposable pearlops_test database');
  assert.equal(new URL(url).pathname,'/pearlops_test');
  const config=getConfig({DATABASE_URL:url,APP_ORIGIN:'http://localhost:5173',NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS});
  const pool=createPool(config);
  let server:ReturnType<Awaited<ReturnType<typeof createApp>>['listen']>|undefined;
  const previous=process.env.ALLOW_DEMO_RESET;
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');
    await migrate(pool);
    process.env.ALLOW_DEMO_RESET='1';
    await seed(pool,{reset:true,festDays:3});
    const other=randomUUID();
    await pool.query("INSERT INTO users(id,email,display_name) VALUES($1,'otherclub@example.test','Other synthetic organiser')",[other]);
    await pool.query("INSERT INTO identities(user_id,provider,subject,password_hash) VALUES($1,'password','otherclub@example.test',$2)",[other,await hashPassword(DEMO_PASSWORD)]);
    await pool.query("INSERT INTO role_memberships(user_id,fest_id,role,club_id) VALUES($1,$2,'organiser',$3)",[other,FEST,OTHER_CLUB]);
    const fest=(await pool.query('SELECT starts_at,ends_at FROM fests WHERE id=$1',[FEST])).rows[0];
    const at=(minutes:number)=>new Date(new Date(fest.starts_at).getTime()+minutes*60000).toISOString();
    const app=await createApp(pool,config);
    server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const address=server.address();assert.ok(address&&typeof address!=='string');
    const base='http://127.0.0.1:'+address.port+'/api';
    async function req(path:string,cookie='',body?:unknown,origin=config.appOrigin){
      const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json',Origin:origin})},body:body===undefined?undefined:JSON.stringify(body)});
      return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]??''};
    }
    const cookies:Record<string,string>={};
    for(const role of ['organiser','otherclub','admin','attendee','vendor','gate']){
      const login=await req('/auth/login','',{email:role+'@example.test',password:DEMO_PASSWORD});
      assert.equal(login.status,200);assert.ok(login.cookie);cookies[role]=login.cookie;
    }
    const org=cookies.organiser,admin=cookies.admin,otherOrg=cookies.otherclub;
    const a=demoVenues[0].id,b=demoVenues[1].id;
    const input=(start:number,end:number,venueId=a as string)=>({id:randomUUID(),venueId,startsAt:at(start),endsAt:at(end),purpose:'Test rehearsal',headcount:30,requirements:'Audio'});
    const create=(data:ReturnType<typeof input>,cookie=org)=>req('/bookings',cookie,data);
    const decide=(id:string,decision:'approve'|'reject'='approve',reason='Conflict')=>req('/bookings/'+id+'/decision',admin,decision==='approve'?{decision}:{decision,reason});
    assert.equal((await req('/venues')).status,401);
    for(const role of ['vendor','attendee','gate']){
      assert.equal((await req('/venues',cookies[role])).status,403);
      assert.equal((await req('/bookings',cookies[role])).status,403);
      assert.equal((await create(input(540,600),cookies[role])).status,403);
    }
    assert.equal((await req('/venues',org)).data.venues.length,3);
    assert.equal((await create(input(540,600),admin)).status,403);
    for(const invalid of [input(600,600),input(600,540),input(-1,80),input(4310,4330),{...input(540,600),headcount:221},{...input(540,600),startsAt:'2026-12-28T09:00:00'},{...input(540,600),clubId:OTHER_CLUB}]){
      assert.equal((await create(invalid)).status,400);
    }
    assert.equal((await create(input(540,600,randomUUID()))).status,404);
    const first=input(540,630),equal=input(540,630),partial=input(600,660),adjacent=input(630,720),different=input(540,630,b),contained=input(550,580);
    assert.equal((await create(first)).status,201);
    assert.equal((await create(first)).status,200);
    assert.equal((await create({...first,purpose:'Changed'})).status,409);
    assert.equal((await create(equal,otherOrg)).status,201);
    for(const item of [partial,adjacent,different,contained])assert.equal((await create(item)).status,201);
    assert.equal((await req('/bookings',org)).data.bookings.some((v:{id:string})=>v.id===equal.id),false);
    assert.deepEqual((await req('/bookings',otherOrg)).data.bookings.map((v:{id:string})=>v.id),[equal.id]);
    assert.equal((await req('/bookings/'+equal.id+'/decision',org,{decision:'approve'})).status,403);
    assert.equal((await req('/bookings/'+first.id+'/decision',admin,{decision:'approve'},'https://evil.test')).status,403);
    assert.equal((await req('/venues',org)).data.approved.length,0);
    // Explicitly hold the real venue row until BOTH HTTP approval transactions are waiting.
    const lock=await pool.connect();
    let pending:Promise<Awaited<ReturnType<typeof decide>>[]>|undefined;
    let waiters=0;
    try{
      await lock.query('BEGIN');
      await lock.query('SELECT id FROM venues WHERE id=$1 FOR UPDATE',[a]);
      pending=Promise.all([decide(first.id),decide(equal.id)]);
      for(let i=0;i<70;i++){
        const waiting=await pool.query(`SELECT count(*)::int AS count FROM pg_stat_activity
          WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id,capacity FROM venues%'`);
        waiters=waiting.rows[0].count;
        if(waiters>=2)break;
        await sleep(50);
      }
    }finally{await lock.query('ROLLBACK');lock.release();}
    const results=await pending!;
    assert.equal(waiters,2,'Both approvals must actually contend for the PostgreSQL lock');
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const winner=results[0].status===200?first:equal,loser=winner===first?equal:first;
    assert.equal(results.find(r=>r.status===409)?.data.error.code,'BOOKING_CONFLICT');
    assert.equal((await decide(winner.id)).status,200); // Retry has no duplicate audit.
    assert.equal((await decide(partial.id)).status,409);
    assert.equal((await decide(contained.id)).status,409);
    assert.equal((await decide(adjacent.id)).status,200);
    assert.equal((await decide(different.id)).status,200);
    assert.equal((await decide(loser.id,'reject','')).status,400);
    assert.equal((await decide(loser.id,'reject')).status,200);
    assert.equal((await decide(loser.id,'reject')).status,200);
    assert.equal((await decide(loser.id)).status,409);
    assert.equal((await decide(winner.id,'reject')).status,409);
    const history=(await req('/bookings',admin)).data.bookings;
    assert.equal(history.find((v:{id:string})=>v.id===loser.id).rejection_reason,'Conflict');
    assert.equal((await req('/venues',org)).data.approved.length,3);
    const audit=await pool.query("SELECT action,count(*)::int AS count FROM audit_events WHERE entity_type='booking' GROUP BY action ORDER BY action");
    assert.deepEqual(audit.rows,[{action:'booking_approved',count:3},{action:'booking_rejected',count:1},{action:'booking_requested',count:6}]);
    const overlaps=await pool.query(`SELECT count(*)::int AS count FROM booking_requests a JOIN booking_requests b
      ON a.id<b.id AND a.fest_id=b.fest_id AND a.venue_id=b.venue_id
      AND a.starts_at<b.ends_at AND a.ends_at>b.starts_at WHERE a.status='approved' AND b.status='approved'`);
    assert.equal(overlaps.rows[0].count,0);
    console.log('Verified two simultaneous venue lock waiters, exactly one approval, conflict/adjacency/scopes and audit.');
  }finally{
    if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));
    await pool.end();
    if(previous===undefined)delete process.env.ALLOW_DEMO_RESET;else process.env.ALLOW_DEMO_RESET=previous;
  }
});
