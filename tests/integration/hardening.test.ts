import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createPool } from '../../server/shared/db.ts';
import { getConfig } from '../../server/shared/config.ts';
import { migrate } from '../../server/db/migrate.ts';
import { seed,FEST,DEMO_PASSWORD } from '../../server/db/seed.ts';

test('demo seed duration, expired seed protection and actual built loopback startup',async()=>{
  const url=process.env.TEST_DATABASE_URL;
  assert.ok(url);assert.equal(new URL(url).pathname,'/pearlops_test');
  const pool=createPool(getConfig({DATABASE_URL:url,DATABASE_TLS:process.env.DATABASE_TLS}));
  const previous=process.env.ALLOW_DEMO_RESET;
  let child:ChildProcess|undefined;
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');
    await migrate(pool);process.env.ALLOW_DEMO_RESET='1';
    await assert.rejects(()=>seed(pool,{festDays:91}),/duration/);
    await seed(pool,{reset:true,festDays:10});
    // Exercise the exact non-destructive rename migration on a legacy seed and a second fest.
    const legacy='PearlOps Demo Fest', other='00000000-0000-4000-8000-000000000002';
    const name=async(id:string)=>(await pool.query('SELECT name FROM fests WHERE id=$1',[id])).rows[0].name;
    assert.equal(await name(FEST),'ATLAS Demo Fest');
    await pool.query('UPDATE fests SET name=$2 WHERE id=$1',[FEST,legacy]);
    await pool.query('INSERT INTO fests(id,name,starts_at,ends_at) SELECT $2,name,starts_at,ends_at FROM fests WHERE id=$1',[FEST,other]);
    const renameSql=await readFile(new URL('../../db/migrations/005_atlas_brand.sql',import.meta.url),'utf8');
    const before=(await pool.query('SELECT starts_at,ends_at FROM fests WHERE id=$1',[FEST])).rows[0];
    await pool.query(renameSql);await pool.query(renameSql);
    assert.equal(await name(FEST),'ATLAS Demo Fest');assert.equal(await name(other),legacy);
    assert.deepEqual((await pool.query('SELECT starts_at,ends_at FROM fests WHERE id=$1',[FEST])).rows[0],before);
    await pool.query("UPDATE fests SET name='Custom demo festival' WHERE id=$1",[FEST]);
    await pool.query(renameSql);assert.equal(await name(FEST),'Custom demo festival');
    await pool.query("UPDATE fests SET name='ATLAS Demo Fest' WHERE id=$1",[FEST]);
    await pool.query('DELETE FROM fests WHERE id=$1',[other]);
    const days=async()=>Number((await pool.query('SELECT extract(epoch FROM (ends_at-starts_at))/86400 AS days FROM fests WHERE id=$1',[FEST])).rows[0].days);
    assert.equal(await days(),10);await seed(pool,{festDays:15});assert.equal(await days(),10,'Ordinary seed must not extend or replace existing data');
    await pool.query("UPDATE fests SET starts_at=now()-interval '5 days',ends_at=now()-interval '2 days' WHERE id=$1",[FEST]);
    await assert.rejects(()=>seed(pool),/has ended/);assert.equal(await days(),3);
    await seed(pool,{reset:true});assert.equal(await days(),60);

    const free=createServer();free.listen(0,'127.0.0.1');await once(free,'listening');
    const address=free.address();assert.ok(address&&typeof address!=='string');const port=address.port;await new Promise<void>(r=>free.close(()=>r()));
    const origin='http://127.0.0.1:'+port;
    child=spawn(process.execPath,['dist/server/index.js'],{env:{...process.env,DATABASE_URL:url,APP_ORIGIN:origin,PORT:String(port),NODE_ENV:'test',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',GOOGLE_TEST_SUBJECT:'',GOOGLE_REDIRECT_URI:''},stdio:'ignore'});
    let healthy=false;
    for(let i=0;i<80;i++){
      if(child.exitCode!==null)break;
      try{healthy=(await fetch(origin+'/api/health',{signal:AbortSignal.timeout(500)})).ok;}catch{/* waiting for startup */}
      if(healthy)break;await sleep(100);
    }
    assert.ok(healthy,'Built entry point failed to start');
    const home=await fetch(origin);assert.equal(home.status,200);assert.match(home.headers.get('content-type')??'',/text\/html/);const html=await home.text();assert.match(html,/id="root"/);assert.match(html,/<title>ATLAS \| Fest operations<\/title>/);
    const missing=await fetch(origin+'/api/no-such-route');assert.equal(missing.status,404);assert.equal((await missing.json()).error.code,'NOT_FOUND');
    const login=await fetch(origin+'/api/auth/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({email:'admin@example.test',password:DEMO_PASSWORD})});
    assert.equal(login.status,200);assert.match(login.headers.get('set-cookie')??'',/HttpOnly/);
    console.log('Verified configurable/non-destructive demo seed, expiry rejection, actual built HTML and same-origin login.');
  }finally{
    if(child&&child.exitCode===null&&child.signalCode===null){const exit=once(child,'exit');child.kill();await exit;}
    if(previous===undefined)delete process.env.ALLOW_DEMO_RESET;else process.env.ALLOW_DEMO_RESET=previous;
    await pool.end();
  }
});
