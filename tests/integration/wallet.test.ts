import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes,randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from '../../server/app.ts';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { seed,FEST,VENDOR,OTHER_VENDOR,DEMO_PASSWORD,demoUsers } from '../../server/db/seed.ts';
import { hashPassword,hashToken } from '../../server/shared/security.ts';
import { newCouponCode } from '../../server/shared/coupon-code.ts';

test('real PostgreSQL wallet idempotency, competing debits, coupon scope/expiry and exactly-once settlement',async()=>{
  const url=process.env.TEST_DATABASE_URL;assert.ok(url);assert.equal(new URL(url).pathname,'/pearlops_test');
  const config=getConfig({DATABASE_URL:url,APP_ORIGIN:'http://localhost:5173',NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')});
  const pool=createPool(config);let server:ReturnType<Awaited<ReturnType<typeof createApp>>['listen']>|undefined;
  const prior=process.env.ALLOW_DEMO_RESET;
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');
    await migrate(pool);process.env.ALLOW_DEMO_RESET='1';await seed(pool,{reset:true});
    const secondVendor=randomUUID();
    await pool.query("INSERT INTO users(id,email,display_name) VALUES($1,'othermerchant@example.test','Other merchant')",[secondVendor]);
    await pool.query("INSERT INTO identities(user_id,provider,subject,password_hash) VALUES($1,'password','othermerchant@example.test',$2)",[secondVendor,await hashPassword(DEMO_PASSWORD)]);
    await pool.query("INSERT INTO role_memberships(user_id,fest_id,role,vendor_id) VALUES($1,$2,'vendor',$3)",[secondVendor,FEST,OTHER_VENDOR]);
    const app=await createApp(pool,config);server=app.listen(0,'127.0.0.1');await once(server,'listening');
    const address=server.address();assert.ok(address&&typeof address!=='string');const base='http://127.0.0.1:'+address.port+'/api';
    async function req(path:string,cookie='',body?:unknown,origin=config.appOrigin){
      const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
      return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]??''};
    }
    const cookies:Record<string,string>={};
    for(const role of ['attendee','vendor','othermerchant','organiser','admin','gate']){
      const login=await req('/auth/login','',{email:role+'@example.test',password:DEMO_PASSWORD});assert.equal(login.status,200);cookies[role]=login.cookie;
    }
    const registration=await req('/auth/register','',{email:'walletother@example.test',displayName:'Other attendee',password:DEMO_PASSWORD});assert.equal(registration.status,201);
    const other=registration.cookie,a=cookies.attendee,v=cookies.vendor,wrong=cookies.othermerchant;
    const wallet=()=>req('/wallet',a);
    const top=(requestId:string,amountPaise:number,cookie=a)=>req('/wallet/topup',cookie,{requestId,amountPaise});
    const issue=(requestId:string,amountPaise:number,vendorId:string=VENDOR)=>req('/wallet/coupons',a,{requestId,amountPaise,vendorId});
    const verify=(code:string,cookie=v)=>req('/vendor/coupons/verify',cookie,{code});
    const redeem=(code:string,requestId:string,cookie=v)=>req('/vendor/coupons/redeem',cookie,{code,requestId});
    assert.equal((await req('/wallet')).status,401);
    for(const role of ['vendor','organiser','admin','gate']){
      assert.equal((await req('/wallet',cookies[role])).status,403);
      assert.equal((await top(randomUUID(),100,cookies[role])).status,403);
    }
    for(const role of ['attendee','organiser','admin','gate']){
      assert.equal((await req('/vendor/redemptions',cookies[role])).status,403);
      assert.equal((await verify(newCouponCode(),cookies[role])).status,403);
    }
    assert.equal((await wallet()).data.balancePaise,0);
    const k=randomUUID();
    assert.equal((await req('/wallet/topup',a,{requestId:k,amountPaise:10000},'https://evil.test')).status,403);
    assert.equal((await top(randomUUID(),1.2)).status,400);
    // Simulate lost response after successful commit by ignoring first response body.
    assert.equal((await top(k,10000)).status,201);
    const retry=await top(k,10000);assert.equal(retry.status,200);assert.equal(retry.data.replayed,true);
    assert.equal((await top(k,20000)).status,409);
    assert.equal((await issue(k,10000)).status,409);
    assert.equal((await wallet()).data.balancePaise,10000);
    assert.equal((await issue(randomUUID(),100,randomUUID())).status,404);
    // Lock wallet in a third connection to prove both API requests contend concurrently.
    async function contend(lockSql:string,params:unknown[],like:string,ops:()=>Promise<Awaited<ReturnType<typeof req>>[]>){
      const lock=await pool.connect();let pending:Promise<Awaited<ReturnType<typeof req>>[]>|undefined;let waiters=0;
      try{
        await lock.query('BEGIN');await lock.query(lockSql,params);pending=ops();
        for(let attempt=0;attempt<70;attempt++){
          waiters=(await pool.query<{count:number}>("SELECT count(*)::int AS count FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE $1",[like])).rows[0]!.count;
          if(waiters>=2)break;await sleep(50);
        }
      }finally{await lock.query('ROLLBACK');lock.release();}
      const results=await pending!;assert.equal(waiters,2,'Two concurrent lock waiters required');return results;
    }
    const first=randomUUID(),second=randomUUID();
    const purchases=await contend('SELECT user_id FROM wallets WHERE fest_id=$1 AND user_id=$2 FOR UPDATE',[FEST,demoUsers[0]!.id],'SELECT balance_paise FROM wallets%',()=>Promise.all([issue(first,7000),issue(second,7000)]));
    assert.deepEqual(purchases.map(r=>r.status).sort(),[201,409]);
    assert.equal(purchases.find(r=>r.status===409)?.data.error.code,'INSUFFICIENT_FUNDS');
    const winner=purchases.find(r=>r.status===201)!;
    const winningKey=purchases[0].status===201?first:second;
    const couponId=winner.data.couponId;
    const issueRetry=await issue(winningKey,7000);assert.equal(issueRetry.status,200);assert.equal(issueRetry.data.couponId,couponId);
    assert.equal((await issue(winningKey,7000,OTHER_VENDOR)).status,409);
    const snapshot=(await wallet()).data;assert.equal(snapshot.balancePaise,3000);assert.equal(snapshot.entries.length,2);assert.equal(snapshot.coupons.length,1);
    assert.ok(!JSON.stringify(snapshot).includes('token_hash'));assert.ok(!JSON.stringify(snapshot).includes('token_encrypted'));
    const getCode=await req('/wallet/coupons/'+couponId+'/code',a);assert.equal(getCode.status,200);
    const code=getCode.data.code as string;assert.ok(code.startsWith('POC1:'));
    assert.ok((await req('/wallet/coupons/'+couponId+'/code',a)).data.code===code,'Redisplay must preserve code');
    assert.equal((await req('/wallet/coupons/'+couponId+'/code',other)).status,404);
    assert.equal((await req('/wallet/coupons/'+couponId+'/code',v)).status,403);
    const stored=(await pool.query('SELECT token_hash,token_encrypted FROM coupons WHERE id=$1',[couponId])).rows[0];
    assert.ok(stored.token_hash===hashToken(code)&&!stored.token_encrypted.includes(code),'Token hash and encrypted storage only');
    assert.equal((await verify(newCouponCode())).status,404);
    assert.equal((await verify('POC1:forged')).status,400);
    assert.equal((await verify(code,wrong)).status,403);
    assert.equal((await redeem(code,randomUUID(),wrong)).status,403);
    const verified=await verify(code);assert.equal(verified.status,200);assert.equal(verified.data.amountPaise,7000);
    assert.equal((await req('/vendor/coupons/redeem',v,{code,requestId:randomUUID(),amountPaise:1})).status,400);
    const r1=randomUUID(),r2=randomUUID();
    const results=await contend('SELECT id FROM coupons WHERE id=$1 FOR UPDATE',[couponId],'SELECT c.id,c.vendor_id,c.amount_paise%',()=>Promise.all([redeem(code,r1),redeem(code,r2)]));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const redemptionKey=results[0].status===201?r1:r2;
    assert.equal((await redeem(code,redemptionKey)).status,200);
    assert.equal((await redeem(code,randomUUID())).status,409);
    assert.equal((await verify(code)).status,409);
    assert.equal((await req('/wallet/coupons/'+couponId+'/code',a)).status,409);
    assert.equal((await wallet()).data.balancePaise,3000);
    const vendorHistory=(await req('/vendor/redemptions',v)).data;assert.equal(vendorHistory.totalPaise,'7000');assert.equal(vendorHistory.count,'1');
    assert.equal((await req('/vendor/redemptions',wrong)).data.totalPaise,'0');
    const next=await issue(randomUUID(),1000);assert.equal(next.status,201);
    const nextCode=(await req('/wallet/coupons/'+next.data.couponId+'/code',a)).data.code as string;
    assert.equal((await redeem(nextCode,redemptionKey)).status,409);
    await pool.query("UPDATE coupons SET created_at=clock_timestamp()-interval '2 hours',expires_at=clock_timestamp()-interval '1 hour' WHERE id=$1",[next.data.couponId]);
    assert.equal((await verify(nextCode)).data.error.code,'EXPIRED');assert.equal((await redeem(nextCode,randomUUID())).data.error.code,'EXPIRED');
    assert.equal((await req('/wallet/coupons/'+next.data.couponId+'/code',a)).status,409);
    const invariant=await pool.query(`SELECT w.balance_paise,
      coalesce(sum(CASE e.kind WHEN 'topup' THEN e.amount_paise ELSE -e.amount_paise END),0)::int AS ledger_balance
      FROM wallets w LEFT JOIN wallet_entries e ON (e.fest_id,e.user_id)=(w.fest_id,w.user_id)
      WHERE w.fest_id=$1 AND w.user_id=$2 GROUP BY w.balance_paise`,[FEST,demoUsers[0]!.id]);
    assert.deepEqual(invariant.rows[0],{balance_paise:2000,ledger_balance:2000});
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM coupon_redemptions")).rows[0].n,1);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_events WHERE action='coupon_redeemed'")).rows[0].n,1);
    console.log('Verified two real wallet-lock waiters, two coupon-lock waiters, exactly one debit winner and settlement; ledger, idempotency, expiry and scope.');
  }finally{
    if(server)await new Promise<void>(resolve=>server!.close(()=>resolve()));
    await pool.end();if(prior===undefined)delete process.env.ALLOW_DEMO_RESET;else process.env.ALLOW_DEMO_RESET=prior;
  }
});
