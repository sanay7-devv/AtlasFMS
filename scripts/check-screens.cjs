// Visual/navigation audit over the built client, with real disposable PostgreSQL by default.
// --ui-only intentionally intercepts API responses; this is NOT integration evidence.
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {randomBytes}=require('node:crypto');
const os=require('node:os'),path=require('node:path'),express=require('express');
function playwright(){try{return require('playwright');}catch{return require(path.join(os.homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'));}}
const uiOnly=process.argv.includes('--ui-only'),startupOnly=process.argv.includes('--startup-only');
// Capture only fictional fixture screens, never actual private guest/pass/coupon codes.
const shots=uiOnly&&process.argv.includes('--shots');
const screens={
 attendee:[['Overview','ATLAS Demo Fest','Account and access'],['Wallet','Wallet & coupons','Available balance'],['My entry pass','My entry pass','Show entry pass']],
 organiser:[['Overview','ATLAS Demo Fest','Account and access'],['Venue calendar','Venue calendar','Confirmed reservations'],['My requests','My requests','Filter requests']],
 vendor:[['Overview','ATLAS Demo Fest','Account and access'],['Verify coupon','Verify coupon','Verification result'],['Redemption history','Redemption history','Recent redemptions']],
 gate:[['Overview','ATLAS Demo Fest','Account and access'],['Verify entry pass','Verify entry pass','Verification result'],['Attendance history','Attendance history','Refresh']],
 admin:[['Overview','ATLAS Demo Fest','Account and access'],['Venue calendar','Venue calendar','Confirmed reservations'],['Approvals','Venue approvals','Filter requests'],['Guests & logistics','Guests & logistics','Registered guests'],['Fest overview','Fest overview','Merchant settlements'],['Demo accounts','Demo accounts','Name']],
};
let step='setup',layouts=0,views=0;
const widths=[320,390,768,1024,1440];
const fixtureFest={name:'ATLAS Demo Fest',starts_at:'2026-12-26T00:00:00+05:30',ends_at:'2026-12-29T00:00:00+05:30'};
// Browser-only sample responses with fictional content; never used by the real path or shipped app.
async function fixture(page){
 let role=null,registered=false;
 const venue={id:'00000000-0000-4000-8000-000000000031',name:'Auditorium A',location:'Academic block',capacity:220,equipment:['Stage','Audio system','Projector']};
 const vendor={id:'00000000-0000-4000-8000-000000000021',name:'Canteen Corner'};
 const pass={code:'SCREEN-AUDIT-FIXTURE-NOT-A-REAL-PASS',valid_from:fixtureFest.starts_at,expires_at:fixtureFest.ends_at,checked_at:null};
 await page.route('**/api/**',async route=>{
  const p=new URL(route.request().url()).pathname.slice(4),body=route.request().postDataJSON?.()??{},respond=(data,status=200)=>route.fulfill({status,json:data});
  const err=(status,message)=>respond({error:{code:'FIXTURE',message}},status);
  if(p==='/auth/options')return respond({googleEnabled:false});
  if(p==='/auth/login'){if(body.password!=='PearlDemo!2026')return err(401,'Email or password is incorrect.');role=body.email.split('@')[0];return respond({ok:true});}
  if(p==='/auth/register'){role='attendee';registered=true;return respond({ok:true},201);}
  if(p==='/auth/logout'){role=null;return respond({ok:true});}
  if(p==='/guest/invitation')return body.invitation==='fixture-invitation'?respond({...pass,alias:'Demo Screen Artist',event_name:'Demo screen performance',venue_name:venue.name,reporting_at:fixtureFest.starts_at,event_at:fixtureFest.starts_at,logistics:'Synthetic UI fixture'}):err(404,'Invitation unavailable.');
  if(!role)return err(401,'Please sign in.');
  if(p==='/auth/me')return respond({user:{id:'fixture-'+role,displayName:registered?'Screen Audit Attendee':'Demo '+role,email:role+'@example.test',role,festId:'fixture-fest',clubId:role==='organiser'?'fixture-club':null,vendorId:role==='vendor'?vendor.id:null}});
  if(p==='/workspace')return respond({fest:fixtureFest});
  if(p.startsWith('/clubs/'))return respond({club:{name:'Rhythm Collective'}});
  if(p.startsWith('/vendors/'))return respond({vendor});
  if(p==='/venues')return respond({venues:[venue],approved:[]});
  if(p==='/bookings')return respond({bookings:[]});
  if(p==='/wallet')return respond({balancePaise:0,vendors:[vendor],entries:[],coupons:[]});
  if(p==='/entry/pass')return respond(pass);
  if(p==='/vendor/redemptions')return respond({totalPaise:'0',count:'0',items:[]});
  if(p==='/gate/history')return respond({items:[]});
  if(p==='/admin/guests')return route.request().method()==='POST'?respond({ok:true},201):respond({guests:[{id:'fixture-guest',alias:'Demo Screen Artist',event_name:'Demo screen performance',venue_name:venue.name,reporting_at:fixtureFest.starts_at,event_at:fixtureFest.starts_at,logistics:'Synthetic UI fixture',checked_at:null}]});
  if(p==='/admin/guests/fixture-guest/invitation')return respond({invitation:'fixture-invitation'});
  if(p==='/admin/dashboard')return respond({bookings:{pending:0,approved:0,rejected:0},sales:{total:'0',count:0},attendance:{guests:0,attendees:0,total:0},merchants:[{...vendor,total:'0',count:0}],recent:[],updatedAt:fixtureFest.starts_at});
  if(p==='/admin/people')return respond({users:Object.keys(screens).map(r=>({id:r,displayName:'Demo '+r,role:r}))});
  if(p==='/vendor/coupons/verify'||p==='/gate/verify')return err(400,'Invalid code.');
  return err(403,'Access denied.');
 });
}
async function layout(p,label){
 for(const width of widths){
  await p.setViewportSize({width,height:900});
  const problem=await p.evaluate(()=>{
   const root=document.documentElement;
   if(root.scrollWidth>innerWidth+1)return `document overflow ${root.scrollWidth} > ${innerWidth}`;
   const header=document.querySelector('.workspace-header'),nav=document.querySelector('.sidebar nav');
   if(header&&nav){
    const h=header.getBoundingClientRect(),n=nav.getBoundingClientRect();
    if(h.bottom>n.top+1)return 'header/navigation overlap';
    if(nav.querySelector('.appearance-trigger')||!header.querySelector('.appearance-trigger'))return 'Settings is not separate from workflow navigation';
    const user=header.querySelector('.account strong');
    if(!user||!user.textContent?.trim()||user.getBoundingClientRect().height===0||getComputedStyle(user).visibility==='hidden')return 'signed-in account not visible';
   }
   const numeric=document.querySelector('.numeric-table');
   if(numeric&&Array.from(numeric.querySelectorAll('th:not(:first-child),td:not(:first-child)')).some(el=>getComputedStyle(el).textAlign!=='right'))return 'numeric columns not right aligned';
   // Check visible form/nav controls horizontally; intentionally scrollable tables are exempt.
   for(const el of document.querySelectorAll('button,input:not([type=file]),select,textarea,a')){
    const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
    if(!r.width||!r.height||cs.visibility==='hidden'||el.closest('dialog:not([open]),.table-wrap'))continue;
    if(r.x < -1||r.right > innerWidth+1)return `control outside viewport: ${el.tagName}`;
    if(el.matches('button,select,input:not([type=radio]),textarea,.secondary')&&r.height<43.5)return `small control: ${el.tagName}`;
    if(el.matches('button:disabled')&&(cs.cursor!=='not-allowed'||cs.opacity!=='1'))return 'disabled button uses busy cursor or low opacity';
   }
   const css=getComputedStyle(root),token=name=>css.getPropertyValue('--'+name).trim();
   function luminance(hex){const n=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return n[0]*.2126+n[1]*.7152+n[2]*.0722;}
   for(const [a,b,min] of [['surface','accent',4.5],['surface','accent-hover',4.5],['disabled-ink','disabled-bg',4.5],['muted','canvas',4.5],['nav-ink','highlight',4.5],['focus','canvas',3],['focus','highlight',3]]){
    const [lo,hi]=[luminance(token(a)),luminance(token(b))].sort((x,y)=>x-y);if((hi+.05)/(lo+.05)<min)return `insufficient contrast ${a}/${b}`;
   }
   return null;
  });
  assert.equal(problem,null,`${label} at ${width}px`);layouts++;
 }
}
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
async function theme(p,name){
 await btn(p,'Settings').click(); const dialog=p.getByRole('dialog');await dialog.waitFor();
 assert.equal(await dialog.getByRole('radio').count(),2);
 await dialog.getByRole('radio',{name:new RegExp(name,'i')}).check();
 assert.equal(await p.locator('html').getAttribute('data-theme'),name.toLowerCase());
 await layout(p,`settings ${name}`); await p.keyboard.press('Escape');assert.ok(await btn(p,'Settings').evaluate(e=>e===document.activeElement),'Settings focus did not return');
}
async function ready(p,text){
 if(text==='Filter requests')await p.getByRole('group',{name:text,exact:true}).waitFor();
 else await p.getByText(text,{exact:true}).first().waitFor();
 assert.equal(await p.getByRole('alert').count(),0,'Unexpected error alert');
}
(async()=>{
 const {createApp}=await import('../server/app.ts');const {createPool}=await import('../server/db.ts');const {getConfig}=await import('../server/config.ts');
 const url=process.env.TEST_DATABASE_URL;assert.ok(url&&new URL(url).pathname==='/pearlops_test','Requires disposable pearlops_test');
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const config=getConfig({DATABASE_URL:url,APP_ORIGIN:origin,NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')});
 const pool=createPool(config);let browser;
 try{
  const app=await createApp(pool,config);app.use(express.static(path.resolve('dist/web')));server.on('request',app);
  browser=await playwright().chromium.launch({channel:'chrome',headless:true});
  const errors=[]; async function page(){const p=await browser.newPage({viewport:{width:1440,height:900}});p.setDefaultTimeout(5000);p.on('pageerror',()=>errors.push('Unhandled page exception'));if(uiOnly)await fixture(p);return p;}
  const auth=await page();step='sign-in and registration layout';await auth.goto(origin);await btn(auth,'Sign in').waitFor();assert.equal(await auth.title(),'ATLAS | Fest operations');await auth.locator('.brand').getByText('ATLAS',{exact:true}).waitFor();await layout(auth,'sign-in');await auth.getByText('Demo account credentials',{exact:true}).click();await layout(auth,'demo account picker');
  await btn(auth,'Create a demo attendee account').click();await auth.getByRole('heading',{name:'Create an attendee account'}).waitFor();await layout(auth,'register');await btn(auth,'Back to sign in').click();
  if(startupOnly){
   step='actual login error handling';await auth.getByLabel('Demo email').fill('attendee@example.test');await auth.getByLabel('Password',{exact:true}).fill('IncorrectPassword!');await btn(auth,'Sign in').click();
   await auth.getByRole('alert').waitFor({timeout:18000});const msg=await auth.getByRole('alert').innerText();assert.ok(['Email or password is incorrect.','Service unavailable. Please retry.'].includes(msg),'Unexpected login failure message');assert.deepEqual(errors,[]);
   console.log(`PASS actual HTTP/Chrome startup and authentication UI: ${layouts} layout checks; actual login outcome: ${msg} Authenticated screens not tested.`);return;}
  if(!uiOnly){step='real PostgreSQL identity guard';assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');}
  step='invalid password and registration';await auth.getByLabel('Demo email').fill('attendee@example.test');await auth.getByLabel('Password',{exact:true}).fill('IncorrectPassword!');await btn(auth,'Sign in').click();await auth.getByText('Email or password is incorrect.',{exact:true}).waitFor();
  await btn(auth,'Create a demo attendee account').click();await auth.getByLabel('Display name').fill('Screen Audit Attendee');await auth.getByLabel('Demo email').fill('audit-'+randomBytes(5).toString('hex')+'@example.test');await auth.getByLabel('Password',{exact:true}).fill('PearlDemo!2026');await btn(auth,'Create account').click();await btn(auth,'Wallet').waitFor();assert.equal(await btn(auth,'Approvals').count(),0);await btn(auth,'Sign out').click();await btn(auth,'Sign in').waitFor();await auth.close();
  let invite;
  for(const [role,entries] of Object.entries(screens)){
   const p=await page();step=role+' sign-in';await p.goto(origin);
   const simulatedOutage=route=>route.fulfill({status:503,json:{error:{code:'TEST_OUTAGE',message:'Screen audit simulated outage.'}}});
   if(role==='organiser')await p.route('**/api/workspace',simulatedOutage);await p.getByText('Demo account credentials',{exact:true}).click();
   const roleLabel={attendee:'Attendee',organiser:'Club organiser',vendor:'Vendor',gate:'Gate staff',admin:'Fest administrator'}[role];
   await btn(p,roleLabel).click();await btn(p,'Sign in').click();await btn(p,'Overview').waitFor();await p.locator('.brand').getByText('ATLAS',{exact:true}).waitFor();
   if(role==='organiser'){
    step='workspace recovery after simulated outage';await btn(p,'Retry workspace').waitFor();await btn(p,'Overview').click();await btn(p,'Venue calendar').click();await p.getByText('Fest information unavailable. Retry workspace.',{exact:true}).waitFor();
    await p.unroute('**/api/workspace',simulatedOutage);await btn(p,'Retry workspace').click();await p.getByRole('heading',{name:'Venue calendar'}).waitFor();await ready(p,'Confirmed reservations');console.log('PASS workspace outage remains visible across navigation and retry recovers');
   }
   const nav=await p.getByRole('navigation',{name:'Workspace'}).getByRole('button').allTextContents();assert.deepEqual(nav,entries.map(e=>e[0]),'Role navigation mismatch');
   assert.equal(await p.locator('.workspace-header').getByRole('button',{name:'Settings',exact:true}).count(),1);
   for(const mode of ['Festival','Professional']){
    step=role+' '+mode+' settings';await theme(p,mode);
    for(const [name,heading,marker] of entries){
     step=role+' / '+name+' / '+mode;await btn(p,name).click();await p.getByRole('heading',{name:heading,exact:true}).waitFor();
     if(heading==='Attendance history')await p.waitForFunction(()=>!document.body.innerText.includes('Loading attendance.'));
     await ready(p,marker);assert.equal(await btn(p,name).getAttribute('aria-current'),'page');await layout(p,step);views++;
     console.log('PASS screen',step,'(320/390/768/1024/1440)');
     if(shots){
      const dir=path.resolve('dist/ui-audit');require('node:fs').mkdirSync(dir,{recursive:true});
      const slug=role+'-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+mode.toLowerCase();
      await p.screenshot({path:path.join(dir,slug+'-desktop.png'),fullPage:true});
      await p.setViewportSize({width:390,height:844});await p.screenshot({path:path.join(dir,slug+'-mobile.png'),fullPage:true});
     }
    }
   }
   if(role==='admin'){
    step='guest screen refresh recovery after simulated outage';await p.route('**/api/admin/guests',simulatedOutage);await btn(p,'Guests & logistics').click();await p.getByText('Screen audit simulated outage.',{exact:true}).waitFor();await p.unroute('**/api/admin/guests',simulatedOutage);await btn(p,'Refresh').click();await p.getByRole('alert').waitFor({state:'hidden'});await p.waitForFunction(()=>!document.body.innerText.includes('Loading guests.'));assert.equal(await p.getByRole('alert').count(),0);console.log('PASS guest refresh clears recovered error');
    step='guest registration and invitation screen';await p.getByRole('combobox',{name:'Venue'}).selectOption({label:'Auditorium A'});await p.getByLabel('Fictional guest alias').fill('Demo Screen Artist');await p.getByLabel('Event name').fill('Demo screen performance');await btn(p,'Register guest').click();await p.getByText('Guest registered. Open the invitation below.',{exact:true}).waitFor();await p.locator('.guest-row').filter({hasText:'Demo Screen Artist'}).first().getByRole('button',{name:'Show invitation'}).click();invite=await p.getByRole('textbox',{name:'Private invitation'}).inputValue();assert.ok(invite.startsWith(origin+'/#invite='));
   }
   step=role+' theme/session persistence and logout';await p.reload();await btn(p,'Overview').waitFor();assert.equal(await p.locator('html').getAttribute('data-theme'),'professional');await btn(p,'Sign out').click();await btn(p,'Sign in').waitFor();await p.reload();await btn(p,'Sign in').waitFor();await p.close();
  }
  step='public guest screen';const guest=await page();await guest.goto(invite);await guest.getByRole('heading',{name:'Guest invitation'}).waitFor();await guest.locator('.brand').getByText('ATLAS',{exact:true}).waitFor();await guest.getByText('Demo Screen Artist',{exact:true}).waitFor();await guest.getByRole('img',{name:'Scannable entry pass QR'}).waitFor();await layout(guest,'guest invitation');await theme(guest,'Professional');await layout(guest,'guest invitation Professional');await btn(guest,'Refresh invitation').click();await guest.getByRole('img',{name:'Scannable entry pass QR'}).waitFor();await guest.close();assert.deepEqual(errors,[]);
  console.log(`PASS ${uiOnly?'UI-only simulated responses (NOT integration)':'real PostgreSQL + Chrome'}: ${views} role-screen/theme checks, ${layouts} layout checks, registration, role nav, session/theme persistence and guest invitation.`);
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));await pool.end();}
})().catch(e=>{console.error('Screen audit FAILED at',step,'-',e.name, e.message?.split('\n')[0]);process.exitCode=1;});
