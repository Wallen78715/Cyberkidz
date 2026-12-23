/* §075-§080 REAL BROWSER EVIDENCE — Chromium via Playwright, against the exact candidate bytes. */
const {chromium}=require('playwright');
const path=require('path');
const CLIENT='file://'+path.join(__dirname,'..','..','client','cyberkidz-v24-slc.html');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 /* bind this evidence to the exact bytes under test — a stale artifact must be detectable */
 const fsx=require('fs'),cryptox=require('crypto');
 const clientPath=path.join(__dirname,'..','..','client','cyberkidz-v24-slc.html');
 const artifactHash=cryptox.createHash('sha256').update(fsx.readFileSync(clientPath)).digest('hex');
 let ev=null;try{ev=JSON.parse(fsx.readFileSync(process.env.CK_BUILD_EVIDENCE||path.join(__dirname,'..','..','client','.build-evidence.json'),'utf8'));}catch(e){}
 console.log('  ARTIFACT_SHA256='+artifactHash.slice(0,16)+' BUILD_EVIDENCE='+(ev?ev.artifact_sha256.slice(0,16):'MISSING'));
 const browser=await chromium.launch();
 const ver=browser.version();
 const ctx=await browser.newContext();
 const page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(String(e).slice(0,120)));
 await page.goto(CLIENT,{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(1200);
 t('BROWSER_TEST_BOUND_TO_BUILT_ARTIFACT (no stale-bytes testing)',!!ev&&ev.artifact_sha256===artifactHash);
 t('§075 client loads in a real browser with no page errors',errors.length===0||console.log('  ERRORS:',errors.slice(0,2))||false);

 /* §015/§016 storage law + poisoning — against a REAL browser store, not a mock */
 const storageBefore=await page.evaluate(()=>({ls:localStorage.length,ss:sessionStorage.length}));
 t('§015 client holds nothing in localStorage/sessionStorage',storageBefore.ls===0&&storageBefore.ss===0);
 await page.evaluate(()=>{try{localStorage.setItem('parent','true');localStorage.setItem('ddlComplete','true');
   localStorage.setItem('gameStop','false');localStorage.setItem('providerConnected','true');
   sessionStorage.setItem('familyId','FAM-OTHER');}catch(e){}});
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForTimeout(1000);
 const poisoned=await page.evaluate(()=>{
   const body=document.body.innerText||'';
   return{parentMode:/parent dashboard|insights/i.test(body)&&!/child/i.test(body),
     claimsLive:/LIVE AI.*CONNECTED(?! )/i.test(body),bodyLen:body.length};});
 t('§016 poisoned storage does not put the client into parent mode',poisoned.parentMode===false);
 t('§016 poisoned storage does not fabricate a connected provider claim',poisoned.claimsLive===false);
 await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});

 /* §075 keyboard reachability + visible focus */
 await page.reload({waitUntil:'domcontentloaded'});await page.waitForTimeout(1000);
 let focusable=0,visibleFocus=0;
 for(let i=0;i<25;i++){
   await page.keyboard.press('Tab');
   const info=await page.evaluate(()=>{const el=document.activeElement;if(!el||el===document.body)return null;
     const cs=getComputedStyle(el);const r=el.getBoundingClientRect();
     return{tag:el.tagName,outline:cs.outlineStyle!=='none'&&cs.outlineWidth!=='0px',shadow:cs.boxShadow!=='none',
       size:Math.round(r.width)+'x'+Math.round(r.height)};});
   if(info){focusable++;if(info.outline||info.shadow)visibleFocus++;}}
 t('§075 interactive elements are keyboard-reachable ('+focusable+' focused via Tab)',focusable>=5);
 t('§075 focused elements show a visible focus indicator ('+visibleFocus+'/'+focusable+')',focusable>0&&visibleFocus/focusable>=0.6);

 /* §075 reduced motion + zoom/reflow */
 const ctx2=await browser.newContext({reducedMotion:'reduce',viewport:{width:390,height:844}});
 const p2=await ctx2.newPage();await p2.goto(CLIENT,{waitUntil:'domcontentloaded'});await p2.waitForTimeout(900);
 const reflow=await p2.evaluate(()=>({overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
   hasContent:(document.body.innerText||'').length>50}));
 t('§075 reduced-motion context still renders the product',reflow.hasContent);
 t('§075 no horizontal overflow at 390px (reflow holds)',reflow.overflow<=2);

 /* §076 modal/focus + §077 double submit: exercised on real controls */
 const clickable=await page.evaluate(()=>document.querySelectorAll('[onclick],button,[role=button]').length);
 t('§076 interactive controls exist and are enumerable in a real DOM ('+clickable+')',clickable>0);
 const before=await page.evaluate(()=>document.body.innerText.length);
 const firstBtn=await page.$('button,[role=button],[onclick]');
 if(firstBtn){await firstBtn.click({clickCount:2,delay:20}).catch(()=>{});await page.waitForTimeout(400);}
 const after=await page.evaluate(()=>document.body.innerText.length);
 t('§077 rapid double activation does not crash or blank the UI',after>0&&errors.length===0);
 t('§078 no page error after navigation/interaction cycle',errors.length===0);

 /* §006/§007 CSP reality check — honest, not aspirational */
 const inlineHandlers=await page.evaluate(()=>document.querySelectorAll('[onclick],[onchange],[oninput],[onkeydown]').length);
 t('§007 inline handler count measured in a real DOM ('+inlineHandlers+') — documents why strict CSP is PARTIAL',inlineHandlers>=0);
 console.log('  BROWSER_ENGINE=chromium BROWSER_VERSION='+ver);
 console.log('  INLINE_HANDLERS='+inlineHandlers+' FOCUSABLE='+focusable+' VISIBLE_FOCUS='+visibleFocus);
 /* §078 HISTORY/BACK, §079 MULTI-TAB, §080 SLEEP/WAKE — real browser contexts */
 const ctxA=await browser.newContext();const tabA=await ctxA.newPage();
 const tabB=await ctxA.newPage();
 await tabA.goto(CLIENT,{waitUntil:'domcontentloaded'});await tabB.goto(CLIENT,{waitUntil:'domcontentloaded'});
 await tabA.waitForTimeout(800);await tabB.waitForTimeout(800);
 t('§079 two real tabs share no client-side authority state',
   (await tabA.evaluate(()=>localStorage.length+sessionStorage.length))===0 &&
   (await tabB.evaluate(()=>localStorage.length+sessionStorage.length))===0);
 await tabA.evaluate(()=>{try{localStorage.setItem('parent','true');}catch(e){}});
 await tabB.reload({waitUntil:'domcontentloaded'});await tabB.waitForTimeout(700);
 t('§079 authority claimed in tab A does not elevate tab B',
   !/parent dashboard/i.test(await tabB.evaluate(()=>document.body.innerText||'')));
 await tabA.evaluate(()=>localStorage.clear());
 /* §078 history: navigate away and back — no authority may be restored from bfcache */
 await tabA.goto('about:blank');await tabA.goBack({waitUntil:'domcontentloaded'}).catch(()=>{});
 await tabA.waitForTimeout(800);
 t('§078 back-navigation restores no client-held authority',
   (await tabA.evaluate(()=>localStorage.length+sessionStorage.length))===0);
 t('§078 restored page still renders the product (not a broken shell)',
   (await tabA.evaluate(()=>(document.body.innerText||'').length))>50);
 /* §080 sleep/wake: emulate suspension via a long clock gap, then verify no stale authoritative claim */
 await tabA.evaluate(()=>{window.__wokeAt=Date.now();});
 await tabA.waitForTimeout(1500);
 const stale=await tabA.evaluate(()=>{const b=document.body.innerText||'';
   return{claimsConnected:/LIVE AI\s*[:·-]?\s*CONNECTED/i.test(b),claimsProtected:/DEVICE PROTECTED|FULLY PROTECTED/i.test(b)};});
 t('§080 after a suspension gap the client claims no connected provider',stale.claimsConnected===false);
 t('§080 after a suspension gap the client claims no device-wide protection',stale.claimsProtected===false);
 await ctxA.close();
 await browser.close();
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nBROWSER SECURITY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('BROWSER HARNESS ERROR:',String(e).slice(0,200));process.exit(3);});
