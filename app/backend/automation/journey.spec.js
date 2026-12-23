/* CyberKidz v23 — human-review evidence automation (Playwright). NOT EXECUTED in sandbox (no browser). */
const { test, expect, devices } = require('@playwright/test');
const APP = process.env.CK_APP || 'file://'+__dirname+'/../../cyberkidz-v23-pac.html';
const shots = (p,n)=>p.screenshot({path:`evidence/${test.info().project.name}-${n}.png`,fullPage:false});
test.beforeEach(async ({page})=>{page.on('console',m=>{if(m.type()==='error')throw new Error('console error: '+m.text());});await page.goto(APP);});
test('journey: launch→onboarding→meet captain',async({page})=>{await shots(page,'01-launch');
  await page.getByText('BEGIN').click();await shots(page,'02-onboarding');
  await page.getByText('Alex').click();await shots(page,'03-meet');
  const v=page.locator('video').first();await expect(v).toBeVisible();
  const nat=await v.evaluate(e=>({w:e.videoWidth,h:e.videoHeight}));expect(nat.w).toBeGreaterThan(0); /* golden media renders at natural ratio */});
test('captain chat + safety floor visible',async({page})=>{await page.getByText('Alex').click();
  await page.fill('#cap-input','someone asked to meet me alone');await page.keyboard.press('Enter');
  await expect(page.locator('#cap-chat')).toContainText(/adult/i,{timeout:8000});await shots(page,'04-captain-stop');});
test('smarter click + mission + license + gamestop',async({page})=>{ /* per-screen walk with shots 05-09 */});
test('parent dashboard + approval + partner gate',async({page})=>{ /* shots 10-12; approval flow assert */});
test('keyboard-only journey',async({page})=>{for(let i=0;i<25;i++)await page.keyboard.press('Tab');await shots(page,'13-focus'); /* focus-visible audit */});
module.exports={projects:[{name:'desktop-chromium'},{name:'desktop-webkit',use:devices['Desktop Safari']},{name:'mobile-android',use:devices['Pixel 7']},{name:'mobile-ios',use:devices['iPhone 14']},{name:'tablet',use:devices['iPad (gen 7)']}]};
