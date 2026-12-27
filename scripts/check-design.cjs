// Run after design:build with Playwright available to Node and Chrome installed.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  page.on('request', request=>{ if(/^https?:/.test(request.url())) errors.push('Unexpected network request'); });
  const button = name=>page.getByRole('button',{name,exact:true});
  const theme = ()=>page.locator('html').getAttribute('data-theme');
  const screen = id=>page.getByRole('combobox',{name:'Screen'}).selectOption(id);
  const settings = button('Settings');
  const snapshot = async name=>{
    if(process.env.DESIGN_SHOTS) await page.screenshot({path:'dist/design/'+name+'.png'});
  };
  await page.goto(pathToFileURL('dist/design/preview-offline.html').href);
  assert.match(await page.title(),/^ATLAS/);
  const brandNames=await page.locator('.p-brand > span:last-child').allTextContents();
  assert.ok(brandNames.length>0 && brandNames.every(name=>name==='ATLAS'),'All preview wordmarks must use ATLAS');
  assert.equal(await theme(),'festival');
  await page.evaluate(()=>localStorage.setItem('pearlops.appearance','unknown'));
  await page.reload();
  assert.equal(await theme(),'festival');
  await screen('venues');
  await page.getByLabel('Purpose').fill('Demo rehearsal');
  await settings.focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('radio').count(),2);
  await page.keyboard.press('ArrowDown');
  assert.equal(await theme(),'professional');
  await page.keyboard.press('Escape');
  assert.ok(await settings.evaluate(e=>e===document.activeElement));
  assert.equal(await page.getByLabel('Purpose').inputValue(),'Demo rehearsal');
  await page.reload();
  assert.equal(await theme(),'professional');
  const ids=await page.getByRole('combobox',{name:'Screen'}).locator('option').evaluateAll(opts=>opts.map(o=>o.value));
  assert.equal(ids.length,10);
  let views=0;
  for (const mode of ['professional','festival']) {
    await settings.click();
    await page.locator('input[value="'+mode+'"]').check();
    await button('Done').click();
    await page.reload();
    assert.equal(await theme(),mode);
    await page.setViewportSize({width:1440,height:900});
    await snapshot(mode);
    const ratios=await page.evaluate(()=>{
      const color=k=>getComputedStyle(document.documentElement).getPropertyValue('--'+k).trim();
      function lum(hex) {
        const digits=hex.length===4 ? [...hex.slice(1)].map(c=>c+c).join('') : hex.slice(1);
        const nums=digits.match(/../g).map(c=>parseInt(c,16)/255)
          .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
        return .2126*nums[0]+.7152*nums[1]+.0722*nums[2];
      }
      return [['ink','canvas'],['ink','highlight'],['muted','surface-subtle'],['muted','canvas'],
        ['surface','accent'],['accent','accent-soft'],['success','success-soft'],['warning','warning-soft'],
        ['danger','danger-soft'],['focus','canvas'],['focus','surface'],['focus','highlight']].map(([a,b])=>{
          const [lo,hi]=[lum(color(a)),lum(color(b))].sort((x,y)=>x-y);
          return [a,b,(hi+.05)/(lo+.05)];
        });
    });
    for(const [a,b,ratio] of ratios) assert.ok(ratio>=(a==='focus'?3:4.5),mode+' '+a+' / '+b+' '+ratio);
    console.log(mode,'contrast pairs',ratios.length);
    for(const width of [1440,1024,768,390,375,320]) {
      await page.setViewportSize({width,height:812});
      for(const id of ids){
        await screen(id);
        assert.ok(await page.locator('main').innerText());
        const faults=await page.evaluate(()=>{
          const list=[];
          if(document.documentElement.scrollWidth>innerWidth) list.push('page overflow');
          for(const el of document.querySelectorAll('button,select,input,textarea,.p-panel,.p-notice,.p-request')){
            const r=el.getBoundingClientRect();
            if(!r.width)continue;
            if(r.left<0||r.right>innerWidth+0.5) list.push(el.tagName+' outside screen');
            if(el.matches('button,select,input,textarea')&&r.height<44)list.push(el.tagName+' small target');
          }
          return list;
        });
        assert.deepEqual(faults,[],[mode,width,id,faults].join(' '));
        if(width===390 && ['venues','wallet','vendor','admin'].includes(id))await snapshot(mode+'-'+id);
        views++;
      }
      await settings.click();
      assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth && d.getBoundingClientRect().right<=innerWidth));
      if(width===375)await snapshot(mode+'-settings');
      await button('Done').click();
    }
    await screen('admin');
    await button('Review').first().click();
    assert.ok(await button('Approve').isDisabled());
    assert.ok(await button('Reject').isDisabled());
    await page.getByLabel('Reason for rejection').fill('Occupied');
    assert.ok(await button('Reject').isEnabled());
    await button('Review').click();
    assert.ok(await button('Approve').isEnabled());
    assert.ok(await button('Reject').isDisabled());
    await button('Approve').click();
    assert.ok(await page.getByText(/Approval preview only/).isVisible());
    await screen('venues');
    assert.ok(await page.locator('.p-slot.booked').first().isDisabled());
    await page.locator('.p-slot.available').first().click();
    await page.getByLabel('Purpose').fill('Practice');
    await button('Preview request').click();
    assert.ok(await page.getByText(/No request has been submitted/).isVisible());
    await screen('schedule');
    await button('View active coupon · ₹120').click();
    assert.ok(await page.getByRole('dialog',{name:'Active coupon'}).isVisible());
    assert.ok(await page.locator('dialog.p-coupon').evaluate(d=>d.scrollHeight<=d.clientHeight));
    await page.keyboard.press('Escape');
    await button('Wallet').click();
    await button('View active coupon · ₹120').click();
    await button('Close coupon').click();
    for(const id of ['vendor','gate']) {
      await screen(id);
      await page.getByLabel('Manual fallback code').fill('EXAMPLE');
      for (const state of ['invalid','expired','used','wrong','offline','valid']){
        await page.getByLabel('Design outcome').selectOption(state);
        await button('Preview verification').click();
        const confirm=page.getByRole('button',{name:/confirmation/});
        if(state==='valid'){
          await confirm.click();
          assert.ok(await page.getByText(/receipt shown/).isVisible());
        } else {
          assert.equal(await confirm.count(),0);
          assert.ok(await page.getByRole('alert').isVisible());
        }
      }
    }
    for (const state of ['loading','empty','offline','denied','error','ready']){
      await page.getByRole('combobox',{name:'State'}).selectOption(state);
      assert.ok(await page.locator('main h1').isVisible());
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',views,'responsive screen checks, theme keyboard/reload, decision and scanner previews');
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {console.log('Chrome',browser.version());await check(browser);}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});



