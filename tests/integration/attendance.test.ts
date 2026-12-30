import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes,randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { seed,FEST,VENDOR,demoVenues,DEMO_PASSWORD } from '../../server/db/seed.ts';
import { hashToken } from '../../server/shared/security.ts';
import { newEntryCode } from '../../server/shared/entry-code.ts';
import { newCouponCode } from '../../server/shared/coupon-code.ts';

test('real PostgreSQL invitations, scoped entry, concurrent check-in and changing dashboard aggregates',async()=>{
  const url=process.env.TEST_DATABASE_URL;assert.ok(url);assert.equal(new URL(url).pathname,'/pearlops_test');
  const config=getConfig({DATABASE_URL:url,APP_ORIGIN:'http://localhost:5173',NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')});
  const pool=createPool(config);let server:ReturnType<Awaited<ReturnType<typeof createApp>>['listen']>|undefined;
  const saved=process.env.ALLOW_DEMO_RESET;
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');await migrate(pool);process.env.ALLOW_DEMO_RESET='1';await seed(pool,{reset:true});
    const app=await createApp(pool,config);server=app.listen(0,'127.0.0.1');await once(server,'listening');const address=server.address();assert.ok(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port+'/api';
    async function req(path:string,cookie='',body?:unknown,origin=config.appOrigin){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]??''};}
    const cookies:Record<string,string>={};for(const role of ['attendee','organiser','vendor','gate','admin']){const r=await req('/auth/login','',{email:role+'@example.test',password:DEMO_PASSWORD});assert.equal(r.status,200);cookies[role]=r.cookie;}
    const {attendee:a,vendor:v,gate:g,admin:admin,organiser:o}=cookies;
    const f=(await pool.query('SELECT starts_at FROM fests WHERE id=$1',[FEST])).rows[0];const at=(mins:number)=>new Date(+f.starts_at+mins*60000).toISOString();
    const dashboard=async()=>{const r=await req('/admin/dashboard',admin);assert.equal(r.status,200);return r.data;};let stats=await dashboard();assert.deepEqual(stats.attendance,{guests:0,attendees:0,total:0});assert.equal(stats.sales.total,'0');assert.deepEqual(stats.bookings,{pending:0,approved:0,rejected:0});
    const guest={requestId:randomUUID(),alias:'Demo Artist',eventName:'Demo Performance',venueId:demoVenues[0].id,reportingAt:at(600),eventAt:at(660),logistics:'Meet demo coordinator.'};
    for(const role of [a,v,g,o]){assert.equal((await req('/admin/guests',role,guest)).status,403);assert.equal((await req('/admin/dashboard',role)).status,403);}
    assert.equal((await req('/admin/guests',admin,{...guest,venueId:randomUUID()})).status,404);
    assert.equal((await req('/admin/guests',admin,{...guest,reportingAt:at(-5)})).status,400);
    const created=await req('/admin/guests',admin,guest);assert.equal(created.status,201);const id=created.data.guestId;
    assert.equal((await req('/admin/guests',admin,guest)).data.guestId,id);assert.equal((await req('/admin/guests',admin,{...guest,alias:'Changed'})).status,409);
    assert.equal((await req('/admin/guests/'+id+'/invitation',g)).status,403);
    const invite=(await req('/admin/guests/'+id+'/invitation',admin)).data.invitation as string;assert.ok(invite.startsWith('POI1:'));
    assert.equal((await req('/guest/invitation','',{invitation:invite},'https://evil.test')).status,403);
    assert.equal((await req('/guest/invitation','',{invitation:newEntryCode('invite')})).status,404);
    const opened=await req('/guest/invitation','',{invitation:invite});assert.equal(opened.status,200);assert.equal(opened.data.alias,guest.alias);const code=opened.data.code as string;assert.ok(code.startsWith('POP1:')&&!JSON.stringify(opened.data).includes('token_encrypted'));
    const stored=(await pool.query('SELECT id,token_hash,token_encrypted FROM entry_passes WHERE guest_id=$1',[id])).rows[0];assert.ok(stored.token_hash===hashToken(code)&&!stored.token_encrypted.includes(code));
    const verify=(value:string,cookie=g)=>req('/gate/verify',cookie,{code:value});const check=(value:string,key:string,cookie=g)=>req('/gate/checkin',cookie,{code:value,requestId:key});
    for(const role of [a,v,o,admin]){assert.equal((await verify(code,role)).status,403);assert.equal((await check(code,randomUUID(),role)).status,403);}
    assert.equal((await verify(invite)).status,400);assert.equal((await verify(newCouponCode())).status,400);assert.equal((await verify(newEntryCode('pass'))).status,404);assert.equal((await verify(code)).status,200);
    assert.equal((await dashboard()).attendance.total,0);
    const keys=[randomUUID(),randomUUID()];const lock=await pool.connect();let pending:Promise<Awaited<ReturnType<typeof check>>[]>|undefined;let waiters=0;
    try{await lock.query('BEGIN');await lock.query('SELECT id FROM entry_passes WHERE id=$1 FOR UPDATE',[stored.id]);pending=Promise.all(keys.map(k=>check(code,k)));for(let i=0;i<70;i++){waiters=(await pool.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT p.id,CASE WHEN p.guest_id%' ")).rows[0].n;if(waiters>=2)break;await sleep(50);}}finally{await lock.query('ROLLBACK');lock.release();}
    const outcomes=await pending!;assert.equal(waiters,2);assert.deepEqual(outcomes.map(r=>r.status).sort(),[201,409]);const winner=outcomes[0].status===201?keys[0]:keys[1];assert.equal((await check(code,winner)).status,200);assert.equal((await verify(code)).status,409);assert.equal((await check(code,randomUUID())).status,409);
    const entry=await req('/entry/pass',a,{});assert.equal(entry.status,200);const entryCode=entry.data.code as string;assert.ok(entryCode!==(code));assert.ok((await req('/entry/pass',a,{})).data.code===entryCode);assert.equal((await req('/entry/pass',g,{})).status,403);
    assert.equal((await check(entryCode,randomUUID())).status,201);assert.equal((await req('/gate/history',g)).data.items.length,2);
    const second=await req('/admin/guests',admin,{...guest,requestId:randomUUID(),alias:'Expired Guest'});const secondInvite=(await req('/admin/guests/'+second.data.guestId+'/invitation',admin)).data.invitation;
    const secondCode=(await req('/guest/invitation','',{invitation:secondInvite})).data.code;
    await pool.query("UPDATE entry_passes SET valid_from=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' WHERE guest_id=$1",[second.data.guestId]);assert.equal((await verify(secondCode)).data.error.code,'EXPIRED');assert.equal((await check(secondCode,randomUUID())).data.error.code,'EXPIRED');assert.equal((await req('/guest/invitation','',{invitation:secondInvite})).status,409);
    const bookingId=randomUUID();assert.equal((await req('/bookings',o,{id:bookingId,venueId:demoVenues[0].id,startsAt:at(600),endsAt:at(660),purpose:'Demo operation',headcount:10,requirements:''})).status,201);assert.equal((await dashboard()).bookings.pending,1);assert.equal((await req('/bookings/'+bookingId+'/decision',admin,{decision:'approve'})).status,200);
    assert.equal((await req('/wallet/topup',a,{requestId:randomUUID(),amountPaise:10000})).status,201);const coupon=await req('/wallet/coupons',a,{requestId:randomUUID(),amountPaise:3500,vendorId:VENDOR});assert.equal(coupon.status,201);assert.equal((await dashboard()).sales.total,'0');const couponCode=(await req('/wallet/coupons/'+coupon.data.couponId+'/code',a)).data.code;assert.equal((await req('/vendor/coupons/redeem',v,{code:couponCode,requestId:randomUUID()})).status,201);
    stats=await dashboard();assert.deepEqual(stats.attendance,{guests:1,attendees:1,total:2});assert.deepEqual(stats.bookings,{pending:0,approved:1,rejected:0});assert.equal(stats.sales.total,'3500');assert.equal(stats.sales.count,1);assert.equal(stats.merchants.find((m:{id:string})=>m.id===VENDOR).total,'3500');assert.ok(stats.updatedAt);
    assert.ok(Number.isInteger(stats.venuesCount)&&stats.venuesCount>=1);
    assert.ok(Number.isInteger(stats.showCheckins)&&stats.showCheckins>=0);
    assert.deepEqual(stats.queues,{pendingBookings:0,pendingProposals:0,pendingFunds:0,pendingBills:0});
    assert.ok(Array.isArray(stats.queuePreviews.bookings)&&Array.isArray(stats.queuePreviews.proposals)&&Array.isArray(stats.queuePreviews.funds)&&Array.isArray(stats.queuePreviews.bills));
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE action='entry_checked_in'")).rows[0].n,2);
    console.log('Verified two real pass lock waiters, exactly one guest check-in, attendee check-in, repeat-safe invitations/pass issuance, role/expiry/type denial and live SQL booking/sales/attendance totals.');
  }finally{if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));await pool.end();if(saved===undefined)delete process.env.ALLOW_DEMO_RESET;else process.env.ALLOW_DEMO_RESET=saved;}
});
