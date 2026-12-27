// Real browser, API and disposable PostgreSQL. Camera uses a synthetic QR video.
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const express=require('express');
const QRCode=require('qrcode');
function playwright(){try{return require('playwright');}catch{return require(path.join(os.homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'));}}

function cameraVideo(code,file){
  const modules=QRCode.create(code,{errorCorrectionLevel:'M'}).modules;
  const w=640,h=480,scale=9,offsetX=Math.floor((w-modules.size*scale)/2),offsetY=Math.floor((h-modules.size*scale)/2);
  const frame=Buffer.alloc(w*h*3/2,128);frame.fill(235,0,w*h);
  for(let y=0;y<modules.size;y++)for(let x=0;x<modules.size;x++)if(modules.get(y,x)){
    for(let row=0;row<scale;row++){const start=(offsetY+y*scale+row)*w+offsetX+x*scale;frame.fill(16,start,start+scale);}
  }
  fs.writeFileSync(file,`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\n`);
  for(let i=0;i<30;i++){fs.appendFileSync(file,'FRAME\n');fs.appendFileSync(file,frame);}
}

(async()=>{
  const {createApp}=await import('../server/app.ts');
  const {createPool}=await import('../server/db.ts');
  const {getConfig}=await import('../server/config.ts');
  const {migrate}=await import('../server/migrate.ts');
  const {seed}=await import('../server/seed.ts');
  const url=process.env.TEST_DATABASE_URL;assert.ok(url,'TEST_DATABASE_URL required');assert.equal(new URL(url).pathname,'/pearlops_test');
  const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const config=getConfig({DATABASE_URL:url,APP_ORIGIN:origin,NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')});
  const pool=createPool(config);let browser,cameraBrowser,dir,file;
  const errors=[];
  async function pageFor(b){const p=await b.newPage({viewport:{width:390,height:844}});p.setDefaultTimeout(20000);p.on('pageerror',()=>errors.push('Page exception'));return p;}
  async function login(p,role,heading){await p.goto(origin);await p.getByLabel('Demo email').fill(role+'@example.test');await p.getByLabel('Password',{exact:true}).fill('PearlDemo!2026');await p.getByRole('button',{name:'Sign in',exact:true}).click();await p.getByRole('heading',{name:heading,exact:true}).waitFor();}
  try{
    assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');
    await migrate(pool);process.env.ALLOW_DEMO_RESET='1';await seed(pool,{reset:true});
    const app=await createApp(pool,config);app.use(express.static(path.resolve('dist/web')));server.on('request',app);
    browser=await playwright().chromium.launch({channel:'chrome',headless:true});
    const attendee=await pageFor(browser),vendor=await pageFor(browser);
    console.log('Wallet browser: login, mock top-up and QR issuance');
    await login(attendee,'attendee','Wallet & coupons');
    await attendee.getByRole('button',{name:'Add mock funds'}).click();
    await attendee.getByText('Mock funds added.',{exact:true}).waitFor();
    await attendee.locator('.wallet-balance').getByText('₹100.00',{exact:true}).waitFor();
    await attendee.getByRole('combobox',{name:'Merchant'}).selectOption({label:'Canteen Corner'});
    const balance=attendee.locator('.wallet-balance');
    async function issue(amount,expected){
      await attendee.getByRole('textbox',{name:/Coupon amount/}).fill(String(amount));
      await attendee.getByRole('button',{name:'Issue coupon'}).click();
      await attendee.getByText('Coupon issued. Open it below to display the QR.',{exact:true}).waitFor();
      await balance.getByText(expected,{exact:true}).waitFor();
      const row=attendee.locator('.coupon-row').filter({has:attendee.getByRole('button',{name:'View QR'})}).filter({hasText:`₹${amount}.00`});
      await row.getByRole('button',{name:'View QR'}).click();
      const image=attendee.getByRole('img',{name:'Scannable coupon QR'});await image.waitFor();
      const code=await attendee.getByRole('textbox',{name:'Manual coupon code'}).inputValue();
      const src=await image.getAttribute('src');assert.ok(src?.startsWith('data:image/png;base64,'));assert.ok(code.startsWith('POC1:'));
      await attendee.getByRole('button',{name:'Close coupon'}).click();
      return {code,png:Buffer.from(src.split(',')[1],'base64')};
    }
    const first=await issue(70,'₹30.00');
    await login(vendor,'vendor','Verify coupon');
    console.log('Wallet browser: local QR image decode, review and confirm');
    await vendor.getByLabel('Scan QR image').setInputFiles({name:'demo.png',mimeType:'image/png',buffer:first.png});
    await vendor.getByRole('heading',{name:'Review coupon'}).waitFor();
    await vendor.getByText('₹70.00',{exact:true}).waitFor();
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM coupon_redemptions')).rows[0].n,0);
    await vendor.getByRole('button',{name:'Confirm redemption'}).click();
    await vendor.getByRole('heading',{name:'Redemption complete'}).waitFor();
    await vendor.getByRole('button',{name:'Scan another'}).click();
    // Do not pass secrets through Playwright fill diagnostics: use DOM value and input event.
    async function manual(p,value){await p.getByRole('textbox',{name:'Manual coupon code'}).evaluate((el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));},value);await p.getByRole('button',{name:'Verify code'}).click();}
    await manual(vendor,first.code);
    await vendor.getByText('This coupon has already been redeemed.',{exact:true}).waitFor();
    assert.equal(await vendor.getByRole('button',{name:'Confirm redemption'}).count(),0);
    console.log('Wallet browser: manual entry and simulated live camera');
    const second=await issue(10,'₹20.00');
    await manual(vendor,second.code);await vendor.getByRole('heading',{name:'Review coupon'}).waitFor();
    await vendor.getByRole('button',{name:'Confirm redemption'}).click();await vendor.getByRole('heading',{name:'Redemption complete'}).waitFor();
    const third=await issue(5,'₹15.00');
    dir=fs.mkdtempSync(path.join(os.tmpdir(),'atlas-qr-'));file=path.join(dir,'camera.y4m');cameraVideo(third.code,file);
    cameraBrowser=await playwright().chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+file]});
    const camera=await pageFor(cameraBrowser);await login(camera,'vendor','Verify coupon');
    await camera.getByRole('button',{name:'Start camera'}).click();
    await camera.getByRole('heading',{name:'Review coupon'}).waitFor();
    assert.ok(await camera.locator('video').evaluate(v=>v.srcObject===null));
    await camera.getByRole('button',{name:'Confirm redemption'}).click();await camera.getByRole('heading',{name:'Redemption complete'}).waitFor();
    await camera.getByRole('button',{name:'Redemption history'}).click();
    await camera.getByText('3 successful redemptions · mock value',{exact:true}).waitFor();
    await camera.getByText('₹85.00',{exact:true}).waitFor();
    await attendee.getByRole('button',{name:'Refresh',exact:true}).click();
    await attendee.getByText('No active coupons.',{exact:true}).waitFor();
    await balance.getByText('₹15.00',{exact:true}).waitFor();
    console.log('Wallet browser: committed response lost, reload and recover identical operation');
    const ledgerCount=async()=>Number((await pool.query('SELECT count(*)::int AS n FROM wallet_entries')).rows[0].n);
    const before=await ledgerCount();let committed=false;
    await attendee.route('**/api/wallet/topup',async route=>{const result=await route.fetch();committed=result.status()===201;await route.abort();},{times:1});
    await attendee.route('**/api/wallet',route=>route.abort(),{times:1});
    await attendee.getByRole('button',{name:'Add mock funds'}).click();
    await attendee.getByText(/Check history and retry the saved operation/).waitFor();
    await attendee.getByText('Wallet unavailable. Refresh to retry.',{exact:true}).waitFor();
    assert.ok(committed);assert.equal(await ledgerCount(),before+1);
    await attendee.reload();await attendee.getByRole('heading',{name:'Pending wallet operation'}).waitFor();
    await attendee.getByRole('button',{name:'Retry saved operation'}).click();
    await attendee.getByText('Already recorded earlier. No new debit or credit.',{exact:true}).waitFor();
    await balance.getByText('₹115.00',{exact:true}).waitFor();assert.equal(await ledgerCount(),before+1);
    // A debit can leave zero balance. Recovery must bypass the ordinary fresh-issue balance guard.
    await attendee.getByRole('textbox',{name:/Coupon amount/}).fill('115');
    await attendee.route('**/api/wallet/coupons',async route=>{const result=await route.fetch();committed=result.status()===201;await route.abort();},{times:1});
    await attendee.getByRole('button',{name:'Issue coupon'}).click();
    await attendee.getByText(/Check history and retry the saved operation/).waitFor();
    await balance.getByText('₹0.00',{exact:true}).waitFor();assert.ok(committed);assert.equal(await ledgerCount(),before+2);
    await attendee.getByRole('button',{name:'Overview'}).click();assert.equal(await attendee.getByText('Coming in the next phases.').count(),0);
    await attendee.getByRole('button',{name:'Wallet',exact:true}).click();
    await attendee.getByRole('heading',{name:'Pending wallet operation'}).waitFor();
    await attendee.getByRole('button',{name:'Retry saved operation'}).click();
    await attendee.getByText('Already recorded earlier. No new debit or credit.',{exact:true}).waitFor();
    await balance.getByText('₹0.00',{exact:true}).waitFor();assert.equal(await ledgerCount(),before+2);
    assert.equal(await attendee.getByRole('heading',{name:'Pending wallet operation'}).count(),0);
    for(const p of [attendee,vendor,camera])assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile horizontal overflow');
    assert.deepEqual(errors,[]);
    console.log('PASS real browser: wallet top-up, QR display, image/manual/simulated-camera verification, confirmation, replay, history, balance and mobile widths.');
  }finally{
    if(cameraBrowser)await cameraBrowser.close();if(browser)await browser.close();
    if(file&&fs.existsSync(file))fs.unlinkSync(file);if(dir&&fs.existsSync(dir))fs.rmdirSync(dir);
    await new Promise(resolve=>server.close(resolve));await pool.end();
  }
})().catch(e=>{console.error('Wallet browser check failed:',e.message);process.exitCode=1;});
