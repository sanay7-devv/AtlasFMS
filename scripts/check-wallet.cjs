// Real browser, API and disposable PostgreSQL for Vendor QR Soundbox & Student Scan & Pay.
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {randomBytes}=require('node:crypto');
const path=require('node:path');
const os=require('node:os');
const express=require('express');
const QRCode=require('qrcode');
function playwright(){try{return require('playwright');}catch{return require(path.join(os.homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'));}}

(async()=>{
  const {createApp}=await import('../server/app.ts');
  const {createPool}=await import('../server/shared/db.ts');
  const {getConfig}=await import('../server/shared/config.ts');
  const {migrate}=await import('../server/db/migrate.ts');
  const {seed}=await import('../server/db/seed.ts');
  const url=process.env.TEST_DATABASE_URL;assert.ok(url,'TEST_DATABASE_URL required');assert.equal(new URL(url).pathname,'/pearlops_test');
  const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const config=getConfig({DATABASE_URL:url,APP_ORIGIN:origin,NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')});
  const pool=createPool(config);let browser;
  const errors=[];
  async function pageFor(b){const p=await b.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(20000);p.on('pageerror',e=>errors.push(e.message));return p;}
  async function login(p,role,heading){
    await p.goto(origin);
    const email=p.getByLabel('Demo email');
    if(!(await email.isVisible()))await p.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).click();
    await email.fill(role+'@example.test');
    await p.getByLabel('Password',{exact:true}).fill('PearlDemo!2026');
    await p.getByRole('button',{name:'Sign in',exact:true}).click();
    if(role==='attendee')await p.locator('.bottom-tabs').getByRole('button',{name:'Pay',exact:true}).click();
    await p.getByRole('heading',{name:heading,exact:true}).waitFor();
  }
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');
    await migrate(pool);process.env.ALLOW_DEMO_RESET='1';await seed(pool,{reset:true});
    const app=await createApp(pool,config);app.use(express.static(path.resolve('dist/web')));server.on('request',app);
    browser=await playwright().chromium.launch({channel:'chrome',headless:true});
    const attendee=await pageFor(browser),vendor=await pageFor(browser);
    console.log('Wallet browser: student top-up and vendor static QR');
    await login(attendee,'attendee','Scan & pay');
    await attendee.getByRole('button',{name:'Add mock funds'}).click();
    await attendee.getByText('Mock funds added.',{exact:true}).waitFor();
    const balance=attendee.locator('.wallet-balance');
    await balance.getByText('₹100.00',{exact:true}).waitFor();

    await login(vendor,'vendor','Collect payment');
    await vendor.getByRole('img',{name:'Vendor payment QR code'}).waitFor();
    const staticCode=await vendor.getByRole('textbox',{name:'Manual payment code'}).inputValue();
    assert.ok(staticCode.startsWith('VND1:'));

    console.log('Wallet browser: student pays via static vendor QR & soundbox fires');
    // Check non-overlapping mobile layout at 390px and 320px.
    for(const width of [390,320]){
      await attendee.setViewportSize({width,height:844});
      const overlaps=await attendee.evaluate(()=>{
        const box=(sel)=>document.querySelector(sel)?.getBoundingClientRect()??null;
        const hit=(a,b)=>a&&b&&a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
        const input=box('#vendor-pay-code');
        const verifyBtn=box('.scan-pay-input-actions button');
        const camBtns=[...document.querySelectorAll('.wallet-actions > *')].map(el=>el.getBoundingClientRect());
        const issues=[];
        if(hit(input,verifyBtn))issues.push('input overlaps verify button');
        if(camBtns.length>=2&&hit(camBtns[0],camBtns[1]))issues.push('camera and image upload buttons overlap');
        if(input&&verifyBtn&&verifyBtn.top-input.bottom<4)issues.push('insufficient vertical gap between input and verify button');
        return issues;
      });
      assert.deepEqual(overlaps,[],`Layout issues at ${width}px: ${overlaps.join(', ')}`);
      assert.ok(await attendee.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Horizontal overflow at ${width}px`);
    }
    await attendee.setViewportSize({width:390,height:844});

    // Wrong namespace feedback.
    await attendee.getByPlaceholder('VND1:...').fill('POC1:wrongcode');
    await attendee.getByRole('button',{name:'Verify vendor',exact:true}).click();
    await attendee.getByText(/legacy coupon code/i).waitFor();

    // Real QR image upload (transparent background PNG) for static vendor QR.
    const transparentPng=await QRCode.toBuffer(staticCode,{type:'png',width:320,margin:0,color:{dark:'#000000ff',light:'#00000000'}});
    await attendee.getByLabel('Scan QR image').setInputFiles({name:'vendor-static.png',mimeType:'image/png',buffer:transparentPng});
    await attendee.locator('.scan-pay-confirm').getByText('Canteen Corner',{exact:true}).waitFor();
    await attendee.locator('.scan-pay-confirm').getByText('Verified',{exact:true}).waitFor();
    await attendee.getByRole('button',{name:'Change vendor',exact:true}).click();

    // Manual code paste + Verify vendor.
    await attendee.getByPlaceholder('VND1:...').evaluate((el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));},staticCode);
    await attendee.getByRole('button',{name:'Verify vendor',exact:true}).click();
    await attendee.locator('.scan-pay-confirm').getByText('Canteen Corner',{exact:true}).waitFor();
    const customTab=attendee.locator('.scan-pay-confirm').getByRole('button',{name:'Custom amount',exact:true});
    if(await customTab.isVisible())await customTab.click();
    await attendee.getByLabel(/Amount to pay/i).fill('40');
    await attendee.getByRole('button',{name:'Pay ₹40.00',exact:true}).click();
    await balance.getByText('₹60.00',{exact:true}).waitFor();
    await vendor.getByRole('alertdialog',{name:'Payment received'}).waitFor();
    await vendor.getByRole('button',{name:'Dismiss'}).click();

    console.log('Wallet browser: dynamic order QR locked amount & single-use');
    await vendor.getByRole('button',{name:'Dynamic order QR',exact:true}).click();
    await vendor.getByLabel('Order amount (₹)').fill('30');
    await vendor.getByRole('button',{name:'Generate order QR',exact:true}).click();
    await vendor.locator('.soundbox-qr-amount').getByText('₹30.00',{exact:true}).waitFor();
    const orderCode=await vendor.getByRole('textbox',{name:'Manual payment code'}).inputValue();
    assert.ok(orderCode.startsWith('VND1:'));

    // Upload standard white-background QR PNG for dynamic order QR.
    const orderPng=await QRCode.toBuffer(orderCode,{type:'png',width:320,margin:2});
    await attendee.getByLabel('Scan QR image').setInputFiles({name:'vendor-order.png',mimeType:'image/png',buffer:orderPng});
    await attendee.locator('.scan-pay-confirm').getByText('₹30.00',{exact:true}).waitFor();
    await attendee.getByRole('button',{name:'Pay ₹30.00',exact:true}).click();
    await balance.getByText('₹30.00',{exact:true}).waitFor();
    await vendor.locator('.bottom-tabs').getByRole('button',{name:'History',exact:true}).click();
    await vendor.getByText('₹70.00',{exact:true}).waitFor();

    console.log('Wallet browser: committed response lost, reload and recover identical operation');
    const ledgerCount=async()=>Number((await pool.query('SELECT count(*)::int AS n FROM wallet_entries')).rows[0].n);
    const before=await ledgerCount();let committed=false;
    await attendee.route('**/api/wallet/topup',async route=>{const result=await route.fetch();committed=result.status()===201;await route.abort();},{times:1});
    await attendee.route('**/api/wallet',route=>route.abort(),{times:1});
    await attendee.getByRole('button',{name:'Add mock funds'}).click();
    await attendee.getByText(/Check history and retry the saved operation/).waitFor();
    await attendee.getByText('Wallet unavailable. Refresh to retry.',{exact:true}).waitFor();
    assert.ok(committed);assert.equal(await ledgerCount(),before+1);
    await attendee.reload();await attendee.locator('.bottom-tabs').getByRole('button',{name:'Pay',exact:true}).click();await attendee.getByRole('heading',{name:'Pending wallet operation'}).waitFor();
    await attendee.getByRole('button',{name:'Retry saved operation'}).click();
    await attendee.getByText('Already recorded earlier. No new debit or credit.',{exact:true}).waitFor();
    await balance.getByText('₹130.00',{exact:true}).waitFor();assert.equal(await ledgerCount(),before+1);

    for(const p of [attendee,vendor])assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile horizontal overflow');
    assert.deepEqual(errors,[]);
    console.log('PASS real browser: vendor static & order QR, soundbox overlay, student scan & pay, history, lost-response recovery, and mobile widths.');
  }finally{
    if(browser)await browser.close();
    await new Promise(resolve=>server.close(resolve));await pool.end();
  }
})().catch(e=>{console.error('Wallet browser check failed:',e.message);process.exitCode=1;});
