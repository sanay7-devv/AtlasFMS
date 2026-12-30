// Developer-machine E2E test. Uses real Express routes and disposable PostgreSQL.
// The locally installed Codex Playwright runtime is a fallback, not an app dependency.
const assert = require('node:assert/strict');
const {createServer} = require('node:http');
const {once} = require('node:events');
const path = require('node:path');
const os = require('node:os');
const express = require('express');
function playwright(){
  try{return require('playwright');}
  catch{return require(path.join(os.homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'));}
}
(async()=>{
  const {createApp}=await import('../server/app.ts');
  const {createPool}=await import('../server/shared/db.ts');
  const {getConfig}=await import('../server/shared/config.ts');
  const {migrate}=await import('../server/db/migrate.ts');
  const {seed}=await import('../server/db/seed.ts');
  const url=process.env.TEST_DATABASE_URL;
  assert.ok(url,'TEST_DATABASE_URL is required');
  assert.equal(new URL(url).pathname,'/pearlops_test');
  const server=createServer();
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const config=getConfig({DATABASE_URL:url,APP_ORIGIN:origin,NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS});
  const pool=createPool(config);
  let browser;
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');
    await migrate(pool);process.env.ALLOW_DEMO_RESET='1';await seed(pool,{reset:true});
    const app=await createApp(pool,config);
    app.use(express.static(path.resolve('dist/web')));
    server.on('request',app);
    browser=await playwright().chromium.launch({channel:'chrome',headless:true});
    const org=await browser.newPage({viewport:{width:1280,height:850}});
    const admin=await browser.newPage({viewport:{width:1280,height:850}});
    const pageErrors=[];
    for(const page of [org,admin]){
      page.on('pageerror',e=>pageErrors.push(e.message));
      // Safe diagnostics: record status and endpoint only, never headers, bodies or tokens.
      page.on('response',r=>{
        const url=new URL(r.url());
        if(url.origin===origin&&url.pathname.startsWith('/api/')&&r.status()>=400)
          console.log('Browser API response',r.status(),url.pathname);
      });
      page.setDefaultTimeout(15000);
    }
    async function login(page,role){
      await page.goto(origin);
      const email=page.getByLabel('Demo email');
      if(!(await email.isVisible()))await page.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).click();
      await email.fill(role+'@example.test');
      await page.getByLabel('Password',{exact:true}).fill('PearlDemo!2026');
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
    }
    console.log('Browser step: organiser login and room request');
    await login(org,'organiser');
    await org.locator('h1').filter({hasText:/Welcome,/}).waitFor();
    async function submit(title){
      await org.locator('.sidebar nav').getByRole('button',{name:'Request a room',exact:true}).click();
      await org.getByRole('heading',{name:'Request a room',exact:true}).waitFor();
      await org.getByRole('combobox',{name:/Room \/ venue/}).selectOption({index:0});
      await org.getByLabel('Expected headcount').fill('30');
      await org.getByLabel('Purpose / event title').fill(title);
      await org.getByLabel(/Requirements/).fill('Audio');
      await org.getByRole('button',{name:'Submit room request',exact:true}).click();
      await org.getByRole('heading',{name:'My bookings',exact:true}).waitFor();
      await org.locator('.booking-row').filter({hasText:title}).waitFor();
    }
    console.log('Browser step: create two competing requests');
    await submit('Browser rehearsal');
    await submit('Browser conflict');
    console.log('Browser step: admin approval and conflict rejection');
    await login(admin,'admin');
    await admin.getByRole('heading',{name:'Venue approvals'}).waitFor();
    await admin.locator('.booking-row').filter({hasText:'Browser rehearsal'}).getByRole('button',{name:'Review'}).click();
    await admin.getByRole('button',{name:'Approve',exact:true}).click();
    await admin.getByText('Request approved.',{exact:true}).waitFor();
    const conflict=admin.locator('.booking-row').filter({hasText:'Browser conflict'});
    await conflict.getByText('Conflict',{exact:true}).waitFor();
    await conflict.getByRole('button',{name:'Review'}).click();
    assert.ok(await admin.getByRole('button',{name:'Approve',exact:true}).isDisabled());
    await admin.getByLabel('Rejection reason').fill('Slot already assigned');
    await admin.getByRole('button',{name:'Reject',exact:true}).click();
    await admin.getByText('Request rejected.',{exact:true}).waitFor();
    console.log('Browser step: organiser history and timetable');
    await org.locator('.sidebar nav').getByRole('button',{name:'Bookings',exact:true}).click();
    await org.getByRole('button',{name:'Refresh',exact:true}).click();
    await org.locator('.booking-row').filter({hasText:'Browser rehearsal'}).getByText('Approved',{exact:true}).waitFor();
    await org.locator('.booking-row').filter({hasText:'Browser conflict'}).getByText('Rejected',{exact:true}).waitFor();
    await org.locator('.sidebar nav').getByRole('button',{name:"See what's free",exact:true}).click();
    await org.getByRole('heading',{name:"See what's free",exact:true}).waitFor();
    console.log('Browser step: mobile theme, persistence and logout');
    await org.setViewportSize({width:375,height:812});
    const directSettings=org.locator('.bottom-tabs').getByRole('button',{name:'Settings',exact:true});
    if(await directSettings.isVisible()){await directSettings.click();}
    else{await org.locator('.bottom-tabs').getByRole('button',{name:'More',exact:true}).click();await org.getByRole('dialog').getByRole('button',{name:'Settings',exact:true}).click();}
    await org.locator('input[name="settings-theme"][value="professional"]').check({force:true});
    assert.equal(await org.locator('html').getAttribute('data-theme'),'professional');
    assert.ok(await org.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await org.reload();
    await org.locator('h1').filter({hasText:/Welcome,/}).waitFor();
    assert.equal(await org.locator('html').getAttribute('data-theme'),'professional');
    await org.locator('.profile-trigger').click();
    await org.getByRole('menuitem',{name:'Sign out'}).click();
    await org.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).waitFor();
    assert.deepEqual(pageErrors,[]);
    console.log('PASS real browser: organiser login, two requests, admin approve/reject conflict, history, timetable, mobile theme and logout.');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));await pool.end();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
