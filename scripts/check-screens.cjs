// Visual/navigation audit over the built client, with real disposable PostgreSQL by default.
// --ui-only intentionally intercepts API responses; this is NOT integration evidence.
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {once}=require('node:events');
const {randomBytes}=require('node:crypto');
const os=require('node:os'),path=require('node:path'),express=require('express');
function playwright(){try{return require('playwright');}catch{return require(path.join(os.homedir(),'.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'));}}
const uiOnly=process.argv.includes('--ui-only'),startupOnly=process.argv.includes('--startup-only');
const shots=uiOnly&&process.argv.includes('--shots');
const screens={
 attendee:[
  ['Home','Good','ATLAS Wallet'],
  ['Events','Events & shows','Filter events'],
  ['Pay','Scan & pay','Available balance'],
  ['Passes','My entry pass','Show entry pass'],
  ['Announcements','Announcements','Refresh'],
 ],
 organiser:[
  ['Home','Welcome','Approved holds'],
  ["See what's free","See what's free",'Refresh'],
  ['Request a room','Request a room','Submit room request'],
  ['Bookings','My bookings','Filter requests'],
  ['Events','Event proposals','Propose a new event'],
  ['Funds & bills','Funds & reimbursement bills','Request funds'],
 ],
 vendor:[
  ['Collect & Soundbox','Collect payment','Static stall QR'],
  ['Menu & prices','Menu & prices','+ Add an item'],
  ['Payment history','Payment history','Recent payments'],
  ['Stall details','Stall details','Outlet information'],
  ['Announcements','Announcements','Refresh'],
 ],
 gate:[
  ['Verify entry pass','Verify entry pass','Verification result'],
  ['Proshow entry','Proshow entry checker','Verification result'],
  ['Comedy entry','Comedy entry checker','Verification result'],
  ['Attendance history','Attendance history','Refresh'],
  ['Announcements','Announcements','Refresh'],
 ],
 admin:[
  ['Venue timetable','Venue timetable','Refresh'],
  ['Approvals','Venue approvals','Filter requests'],
  ['Funds & bills','Club funds & reimbursements','Fund requests'],
  ['Event proposals','Event proposals','Filter proposals'],
  ['Announcements','Announcements','Refresh'],
  ['Sales','Sales & merchant totals','Merchant breakdown'],
  ['Transfers','Peer wallet transfers','Refresh'],
  ['Attendance','Attendance breakdown','Recent check-ins'],
  ['Rooms & venues','Rooms & venues','Auditorium A'],
  ['Guests & logistics','Guests & logistics','Registered guests'],
  ['Audit log','Audit log','Filter audit action'],
  ['Fest overview','Fest overview','Merchant settlements'],
  ['Demo accounts','Demo accounts','Name'],
 ],
};
const navLabel=role=>({attendee:'Student',organiser:'Club',vendor:'Vendor',gate:'Gate',admin:'Admin'}[role]);
let step='setup',layouts=0,views=0;
const widths=[320,390,768,1024,1440];
const fixtureFest={name:'ATLAS Demo Fest',starts_at:'2026-12-26T00:00:00+05:30',ends_at:'2027-02-28T00:00:00+05:30',closed_at:null,entry_paused_at:null};
async function fixture(page){
 let role=null,registered=false;
 const venue={id:'00000000-0000-4000-8000-000000000031',code:'AUD-A',name:'Auditorium A',location:'Academic block',capacity:220,equipment:['Stage','Audio system','Projector']};
 const vendor={id:'00000000-0000-4000-8000-000000000021',name:'Canteen Corner'};
 const pass={code:'SCREEN-AUDIT-FIXTURE-NOT-A-REAL-PASS',valid_from:fixtureFest.starts_at,expires_at:fixtureFest.ends_at,checked_at:null};
 await page.route('**/api/**',async route=>{
  const p=new URL(route.request().url()).pathname.slice(4),body=route.request().postDataJSON?.()??{},respond=(data,status=200)=>route.fulfill({status,json:data});
  const err=(status,message)=>respond({error:{code:'FIXTURE',message}},status);
  if(p==='/auth/options')return respond({googleEnabled:false});
  if(p==='/public/events')return respond({events:[]});
  if(p==='/auth/login'){if(body.password!=='PearlDemo!2026')return err(401,'Email or password is incorrect.');role=body.email.split('@')[0];return respond({ok:true});}
  if(p==='/auth/register'){role=body.accountType==='outsider'?'outsider':'attendee';registered=true;return respond({ok:true},201);}
  if(p==='/auth/logout'){role=null;return respond({ok:true});}
  if(p==='/guest/invitation')return body.invitation==='fixture-invitation'?respond({...pass,alias:'Demo Screen Artist',event_name:'Demo screen performance',venue_name:venue.name,reporting_at:fixtureFest.starts_at,event_at:fixtureFest.starts_at,logistics:'Synthetic UI fixture'}):err(404,'Invitation unavailable.');
  if(!role)return err(401,'Please sign in.');
  if(p==='/auth/me')return respond({user:{id:'fixture-'+role,displayName:registered?'Screen Audit Attendee':'Demo '+role,email:role+'@example.test',role,festId:'fixture-fest',clubId:role==='organiser'?'fixture-club':null,vendorId:role==='vendor'?vendor.id:null}});
  if(p==='/workspace')return respond({fest:fixtureFest});
  if(p==='/notifications')return respond({items:[],unreadCount:0});
  if(p.startsWith('/clubs/'))return respond({club:{name:'Rhythm Collective'}});
  if(p.startsWith('/vendors/'))return respond({vendor});
  if(p==='/venues')return respond({venues:[venue],approved:[]});
  if(p==='/availability')return respond({fest:fixtureFest,venues:[venue],blocks:[]});
  if(p==='/bookings')return respond({bookings:[]});
  if(p==='/bookings/check')return respond({conflict:null,freeRooms:[],freeTimes:[],overCapacity:false});
  if(p==='/funds')return respond({requests:[],totals:{requestedPaise:0,approvedPaise:0,disbursedPaise:0,billedPaise:0}});
  if(p==='/reimbursements')return respond({bills:[]});
  if(p==='/events')return respond({events:[]});
  if(p==='/announcements'||p==='/admin/announcements')return respond({announcements:[]});
  if(p==='/event-proposals')return respond({proposals:[]});
  if(p==='/wallet')return respond({balancePaise:0,vendors:[vendor],entries:[],coupons:[]});
  if(p==='/entry/pass')return respond(pass);
  if(p==='/vendor/payment-qr/static')return respond({qrId:'qr-1',code:'VND1:FIXTURE-QR-NOT-REAL',mode:'static',vendorName:vendor.name});
  if(p==='/vendor/profile')return respond({vendor:{...vendor,stallNumber:'S-01',category:'Snacks & tea',zone:'Chai Chowk',nearestGate:'Main Gate',openTime:'09:00',closeTime:'22:00',contactPhone:null,description:'Demo stall'}});
  if(p==='/vendor/items')return respond({items:[]});
  if(p==='/vendor/soundbox/latest')return respond({payments:[],serverTime:new Date().toISOString()});
  if(p==='/vendor/payments')return respond({totalPaise:'0',count:0,legacyTotalPaise:'0',legacyCount:0,items:[]});
  if(p==='/vendor/redemptions')return respond({totalPaise:'0',count:'0',items:[]});
  if(p==='/gate/history')return respond({items:[]});
  if(p==='/admin/guests')return route.request().method()==='POST'?respond({ok:true},201):respond({guests:[{id:'fixture-guest',alias:'Demo Screen Artist',event_name:'Demo screen performance',venue_name:venue.name,reporting_at:fixtureFest.starts_at,event_at:fixtureFest.starts_at,logistics:'Synthetic UI fixture',checked_at:null}]});
  if(p==='/admin/guests/fixture-guest/invitation')return respond({invitation:'fixture-invitation'});
  if(p==='/admin/dashboard')return respond({bookings:{pending:0,approved:0,rejected:0},sales:{total:'0',count:0},attendance:{guests:0,attendees:0,total:0},merchants:[{...vendor,total:'0',count:0}],recent:[],updatedAt:fixtureFest.starts_at,venuesCount:1,showCheckins:0,queues:{pendingBookings:0,pendingProposals:0,pendingFunds:0,pendingBills:0},queuePreviews:{bookings:[],proposals:[],funds:[],bills:[]},controls:{festClosed:false,closedAt:null,entryPaused:false,entryPausedAt:null}});
  if(p==='/admin/sales')return respond({totalPaise:'0',count:0,merchants:[{...vendor,total:'0',count:0}],recent:[],updatedAt:fixtureFest.starts_at});
  if(p==='/admin/transfers')return respond({transfers:[],totalPaise:0});
  if(p==='/admin/attendance')return respond({guests:0,attendees:0,total:0,showCheckins:0,recent:[],updatedAt:fixtureFest.starts_at});
  if(p==='/admin/audit')return respond({items:[]});
  if(p==='/admin/people')return respond({users:Object.keys(screens).map(r=>({id:r,displayName:'Demo '+r,role:r}))});
  if(p==='/settings/sessions')return respond({sessions:[]});
  if(p==='/settings/history')return respond({items:[]});
  if(p==='/vendor/coupons/verify'||p==='/gate/verify'||p==='/gate/show-verify')return err(400,'Invalid code.');
  return err(403,'Access denied.');
 });
}
async function layout(p,label){
 for(const width of widths){
  await p.setViewportSize({width,height:900});
  const problem=await p.evaluate(()=>{
   const root=document.documentElement;
   if(root.scrollWidth>innerWidth+1)return `document overflow ${root.scrollWidth} > ${innerWidth}`;
   for(const el of document.querySelectorAll('button,input:not([type=file]),select,textarea,a')){
    const r=el.getBoundingClientRect(),cs=getComputedStyle(el);
    if(!r.width||!r.height||cs.visibility==='hidden'||el.closest('dialog:not([open]),.table-wrap,.bottom-tabs,.tt-scroll,.tt-day-strip,.tt-mobile-rooms'))continue;
    if(r.x < -1||r.right > innerWidth+1)return `control outside viewport: ${el.tagName} (${el.textContent?.slice(0,20)})`;
   }
   return null;
  });
  assert.equal(problem,null,`${label} at ${width}px`);layouts++;
 }
}
const navBtn=(p,name)=>p.locator('.sidebar nav').getByRole('button',{name,exact:true});
async function openSignIn(p){
 const email=p.getByLabel('Demo email');
 if(!(await email.isVisible()))await p.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).click();
 await email.waitFor();
}
async function openSettings(p){
 await p.setViewportSize({width:1440,height:900});
 await p.locator('.sidebar-footer').getByRole('button',{name:'Settings',exact:true}).click();
 await p.getByRole('heading',{name:/Workspace settings|Account settings/}).waitFor();
}
async function theme(p,modeName){
 await openSettings(p);
 await p.locator(`input[name="settings-theme"][value="${modeName.toLowerCase()}"]`).check({force:true});
 assert.equal(await p.locator('html').getAttribute('data-theme'),modeName.toLowerCase());
}
async function ready(p,text){
 if(text==='Filter requests'||text==='Filter events'||text==='Filter proposals'||text==='Filter audit action')await p.getByRole('group',{name:text,exact:true}).waitFor();
 else if(text==='Good')await p.locator('h1').filter({hasText:/Good (morning|afternoon|evening)/}).waitFor();
 else if(text==='Welcome')await p.locator('h1').filter({hasText:/Welcome,/}).waitFor();
 else await p.getByText(text,{exact:true}).first().waitFor();
 assert.equal(await p.getByRole('alert').count(),0,'Unexpected error alert');
}
(async()=>{
 const {createApp}=await import('../server/app.ts');const {createPool}=await import('../server/shared/db.ts');const {getConfig}=await import('../server/shared/config.ts');
 const {migrate}=await import('../server/db/migrate.ts');const {seed}=await import('../server/db/seed.ts');
 const url=process.env.TEST_DATABASE_URL;assert.ok(url&&new URL(url).pathname==='/pearlops_test','Requires disposable pearlops_test');
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
 const config=getConfig({DATABASE_URL:url,APP_ORIGIN:origin,NODE_ENV:'test',DATABASE_TLS:process.env.DATABASE_TLS,COUPON_TOKEN_KEY:randomBytes(32).toString('hex')});
 const pool=createPool(config);let browser;
 try{
  if(!uiOnly){assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');await migrate(pool);process.env.ALLOW_DEMO_RESET='1';await seed(pool,{reset:true});}
  const app=await createApp(pool,config);app.use(express.static(path.resolve('dist/web')));server.on('request',app);
  browser=await playwright().chromium.launch({channel:'chrome',headless:true});
  const errors=[]; const serverErrors=[]; let expectSimulated503=false;
  async function page(){
   const p=await browser.newPage({viewport:{width:1440,height:900}});
   p.setDefaultTimeout(15000);
   p.on('pageerror',e=>errors.push(e.message));
   p.on('response',r=>{
    const u=new URL(r.url());
    if(u.origin===origin&&u.pathname.startsWith('/api/')&&r.status()>=500&&!expectSimulated503){
     console.log('Unexpected 5xx:',r.status(),u.pathname);
     serverErrors.push(`${r.status()} ${u.pathname}`);
    }
   });
   if(uiOnly)await fixture(p);
   return p;
  }
  const auth=await page();
  step='landing page layout';
  await auth.goto(origin);
  assert.equal(await auth.title(),'ATLAS | Fest operations');
  await auth.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).waitFor();
  await layout(auth,'landing');
  step='sign-in and registration layout';
  await openSignIn(auth);
  await layout(auth,'sign-in');
  await auth.getByRole('button',{name:'Create a demo attendee account',exact:true}).click();
  await auth.getByRole('heading',{name:'Create a student account'}).waitFor();
  await layout(auth,'register student');
  await auth.getByRole('button',{name:/Outsider \/ Visitor/}).click();
  await auth.getByRole('heading',{name:'Create an outsider account'}).waitFor();
  await auth.getByRole('button',{name:'Back to sign in',exact:true}).click();
  if(startupOnly){
   step='actual login error handling';
   await auth.getByLabel('Demo email').fill('attendee@example.test');
   await auth.getByLabel('Password',{exact:true}).fill('IncorrectPassword!');
   await auth.getByRole('button',{name:'Sign in',exact:true}).click();
   await auth.getByRole('alert').waitFor({timeout:18000});
   const msg=await auth.getByRole('alert').innerText();
   assert.ok(['Email or password is incorrect.','Service unavailable. Please retry.'].includes(msg),'Unexpected login failure message');
   assert.deepEqual(errors,[]);
   console.log(`PASS actual HTTP/Chrome startup and authentication UI: ${layouts} layout checks; actual login outcome: ${msg} Authenticated screens not tested.`);return;
  }
  if(!uiOnly){step='real PostgreSQL identity guard';assert.equal((await pool.query('SELECT current_database() AS name')).rows[0].name,'pearlops_test');}
  step='invalid password and registration';
  await auth.getByLabel('Demo email').fill('attendee@example.test');
  await auth.getByLabel('Password',{exact:true}).fill('IncorrectPassword!');
  await auth.getByRole('button',{name:'Sign in',exact:true}).click();
  await auth.getByText('Email or password is incorrect.',{exact:true}).waitFor();
  await auth.getByRole('button',{name:'Create a demo attendee account',exact:true}).click();
  await auth.getByLabel('Display name').fill('Screen Audit Attendee');
  await auth.getByLabel('Demo email').fill('audit-'+randomBytes(5).toString('hex')+'@example.test');
  await auth.getByLabel('Password',{exact:true}).fill('PearlDemo!2026');
  await auth.getByRole('button',{name:'Create account',exact:true}).click();
  await navBtn(auth,'Pay').waitFor();
  assert.equal(await navBtn(auth,'Approvals').count(),0);
  await auth.locator('.profile-trigger').click();
  await auth.getByRole('menuitem',{name:'Sign out'}).click();
  await auth.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).waitFor();
  await auth.close();
  let invite;
  for(const [role,entries] of Object.entries(screens)){
   const p=await page();step=role+' sign-in';await p.goto(origin);
   await openSignIn(p);
   const simulatedOutage=route=>route.fulfill({status:503,json:{error:{code:'TEST_OUTAGE',message:'Screen audit simulated outage.'}}});
   if(role==='organiser'){expectSimulated503=true;await p.route('**/api/workspace',simulatedOutage);}
   await p.locator('.demo-desk-row').filter({hasText:new RegExp('^'+navLabel(role))}).first().click();
   await p.getByRole('button',{name:'Sign in',exact:true}).click();
   await p.locator('.sidebar-footer').getByRole('button',{name:'Settings',exact:true}).waitFor();
   if(role==='organiser'){
    step='workspace recovery after simulated outage';
    await p.getByRole('button',{name:'Retry workspace',exact:true}).waitFor();
    await navBtn(p,'Bookings').click();
    await p.getByText('Screen audit simulated outage.',{exact:true}).waitFor();
    await p.unroute('**/api/workspace',simulatedOutage);expectSimulated503=false;
    await p.getByRole('button',{name:'Retry workspace',exact:true}).click();
    await p.getByRole('heading',{name:'My bookings'}).waitFor();
    await ready(p,'Filter requests');
    console.log('PASS workspace outage remains visible across navigation and retry recovers');
   }
   const nav=await p.locator('.sidebar nav').getByRole('button').allTextContents();
   assert.deepEqual(nav.map(t=>t.trim()),entries.map(e=>e[0]),`Role navigation mismatch for ${role}`);
   await p.locator('.topbar-bell-btn').click();
   await p.locator('.topbar-popover').waitFor();
   assert.equal(await p.locator('.topbar-popover .error').count(),0,`Notifications error for ${role}`);
   await p.keyboard.press('Escape');
   for(const mode of ['Festival','Professional']){
    step=role+' '+mode+' settings';await theme(p,mode);
    for(const [name,heading,marker] of entries){
     await p.setViewportSize({width:1440,height:900});
     step=role+' / '+name+' / '+mode;await navBtn(p,name).click();
     if(heading==='Good')await p.locator('h1').filter({hasText:/Good (morning|afternoon|evening)/}).waitFor();
     else if(heading==='Welcome')await p.locator('h1').filter({hasText:/Welcome,/}).waitFor();
     else await p.getByRole('heading',{name:heading,exact:true}).waitFor();
     if(heading==='Attendance history')await p.waitForFunction(()=>!document.body.innerText.includes('Loading attendance.'));
     await ready(p,marker);assert.equal(await navBtn(p,name).getAttribute('aria-current'),'page');await layout(p,step);views++;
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
    await p.setViewportSize({width:1440,height:900});
    step='guest screen refresh recovery after simulated outage';
    expectSimulated503=true;await p.route('**/api/admin/guests',simulatedOutage);
    await navBtn(p,'Guests & logistics').click();
    await p.getByText('Screen audit simulated outage.',{exact:true}).waitFor();
    await p.unroute('**/api/admin/guests',simulatedOutage);expectSimulated503=false;
    await p.getByRole('button',{name:'Refresh',exact:true}).click();
    await p.getByRole('alert').waitFor({state:'hidden'});
    await p.waitForFunction(()=>!document.body.innerText.includes('Loading guests.'));
    assert.equal(await p.getByRole('alert').count(),0);
    console.log('PASS guest refresh clears recovered error');
    step='guest registration and invitation screen';
    await p.getByRole('combobox',{name:'Venue'}).selectOption({label:'Auditorium A'});
    await p.getByLabel('Fictional guest alias').fill('Demo Screen Artist');
    await p.getByLabel('Event name').fill('Demo screen performance');
    await p.getByRole('button',{name:'Register guest',exact:true}).click();
    await p.getByText('Guest registered. Open the invitation below.',{exact:true}).waitFor();
    await p.locator('.guest-row').filter({hasText:'Demo Screen Artist'}).first().getByRole('button',{name:'Show invitation'}).click();
    invite=await p.getByRole('textbox',{name:'Private invitation'}).inputValue();
    assert.ok(invite.startsWith(origin+'/#invite='));
   }
   step=role+' theme/session persistence and logout';
   await p.setViewportSize({width:1440,height:900});
   await p.reload();
   await p.locator('.sidebar-footer').getByRole('button',{name:'Settings',exact:true}).waitFor();
   assert.equal(await p.locator('html').getAttribute('data-theme'),'professional');
   await p.locator('.profile-trigger').click();
   await p.getByRole('menuitem',{name:'Sign out'}).click();
   await p.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).waitFor();
   await p.reload();
   await p.locator('.landing-topbar').getByRole('button',{name:'Sign in',exact:true}).waitFor();
   await p.close();
  }
  step='public guest screen';
  const guest=await page();await guest.goto(invite);
  await guest.getByRole('heading',{name:'Guest invitation'}).waitFor();
  await guest.getByText('Demo Screen Artist',{exact:true}).waitFor();
  await guest.getByRole('img',{name:'Scannable entry pass QR'}).waitFor();
  await layout(guest,'guest invitation');
  await guest.getByRole('button',{name:'Refresh invitation',exact:true}).click();
  await guest.getByRole('img',{name:'Scannable entry pass QR'}).waitFor();
  await guest.close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(serverErrors,[],'Unexpected 5xx API responses: '+serverErrors.join(', '));
  console.log(`PASS ${uiOnly?'UI-only simulated responses (NOT integration)':'real PostgreSQL + Chrome'}: ${views} role-screen/theme checks, ${layouts} layout checks, notifications, registration, role nav, session/theme persistence and guest invitation.`);
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));await pool.end();}
})().catch(e=>{console.error('Screen audit FAILED at',step,'-',e.name, e.message);process.exitCode=1;});
