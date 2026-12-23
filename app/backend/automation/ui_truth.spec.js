/* S-UI — Beauty Final truth gate (§010.3), on the real served document. Presentation may change; truth may not:
   readable text (WCAG AA on solid backgrounds), touch-safe and minimum-size targets, a visible keyboard focus ring,
   reduced motion honoured, no rainbow motif in visible text, and the backend bridge never claims a connection it lacks. */
'use strict';
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const ART=process.env.CK_UI_ARTIFACT||path.join(__dirname,'..','..','client','cyberkidz-v24-slc.html');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const audit=p=>p.evaluate(()=>{
  const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return [0.2126*f(m[0])+0.7152*f(m[1])+0.0722*f(m[2]),m[3]===undefined?1:m[3]];};
  const bgOf=el=>{for(let e=el;e;e=e.parentElement){const c=getComputedStyle(e);if(c.backgroundImage!=='none'||['VIDEO','IMG','CANVAS'].includes(e.tagName))return null;const [L,a]=lum(c.backgroundColor);if(a>0.95)return L;}return 1;};
  let checked=0;const fails=[];
  for(const el of document.querySelectorAll('body *')){const r=el.getBoundingClientRect();if(!r.width||!r.height||r.bottom<0||r.top>innerHeight)continue;
    const cs=getComputedStyle(el);if(cs.visibility!=='visible'||+cs.opacity===0||![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;
    const bg=bgOf(el);if(bg===null)continue;const [fg]=lum(cs.color);const ratio=(Math.max(fg,bg)+0.05)/(Math.min(fg,bg)+0.05);
    const large=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&+cs.fontWeight>=700);checked++;if(ratio<(large?3:4.5))fails.push(el.textContent.trim().slice(0,30)+' '+ratio.toFixed(2));}
  const vis=[...document.querySelectorAll('button,.btn,[data-on-click]')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&r.top<innerHeight&&r.bottom>0&&getComputedStyle(e).visibility==='visible';});
  return {checked,fails,tiny:vis.filter(e=>e.getBoundingClientRect().height<24).length,btnMin:Math.min(...vis.filter(e=>e.matches('.btn')).map(e=>e.getBoundingClientRect().height))};});
(async()=>{
  const srv=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(ART).pipe(r);});await new Promise(r=>srv.listen(8792,r));
  const b=await chromium.launch();const p=await b.newPage({viewport:{width:430,height:900}});
  await p.goto('http://localhost:8792/',{waitUntil:'load'});await p.waitForTimeout(6000);
  const e=await audit(p);
  t('entry: every visible text on a solid background meets WCAG AA ('+e.checked+' checked'+(e.fails.length?'; '+e.fails.slice(0,2).join(' | '):'')+')',e.checked>0&&e.fails.length===0);
  /* truthfulness through the real code path: press the app's own "connect backend" control with no backend running */
  const bridge=await p.evaluate(async()=>{const e=Object.entries(CK_ACT_STATIC).find(([k,f])=>/bridgeConnect\(\)/.test(String(f)));if(!e)return 'no control';
    const el=document.querySelector('[data-on-click="'+e[0]+'"]');if(!el)return 'no element';el.click();await new Promise(r=>setTimeout(r,2600));return (document.getElementById('bridge-chip')||{}).textContent||'';});
  t('bridge state is truthful without a backend: the connect control ends in LOCAL DEMO, never CONNECTED ("'+String(bridge).slice(0,40)+'")',/LOCAL DEMO/.test(bridge)&&!/CONNECTED/.test(bridge.replace('backend not reachable','')));
  await p.evaluate("enterChild('Alex')").catch(()=>0);await p.waitForTimeout(1500);
  const h=await audit(p);
  t('child home: every visible text on a solid background meets WCAG AA ('+h.checked+' checked'+(h.fails.length?'; '+h.fails.slice(0,2).join(' | '):'')+')',h.checked>0&&h.fails.length===0);
  t('no visible control below the 24 px minimum target; primary buttons touch-safe ≥ 44 px (min '+h.btnMin+')',e.tiny===0&&h.tiny===0&&h.btnMin>=44);
  await p.keyboard.press('Tab');const f=await p.evaluate(()=>{const a=document.activeElement;if(!a||a===document.body)return null;const c=getComputedStyle(a);return {w:parseFloat(c.outlineWidth),s:c.outlineStyle};});
  t('keyboard focus is visible (outline ≥ 2 px)',!!f&&f.s!=='none'&&f.w>=2);
  t('no rainbow motif in visible text',await p.evaluate(()=>!/rainbow/i.test(document.body.innerText)));
  const q=await b.newPage({viewport:{width:430,height:900}});await q.emulateMedia({reducedMotion:'reduce'});await q.goto('http://localhost:8792/',{waitUntil:'load'});await q.waitForTimeout(2500);
  const running=await q.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running'&&(a.effect&&a.effect.getTiming().duration>50)).length);
  t('reduced motion honoured: no running animation longer than 50 ms ('+running+')',running===0);
  await b.close();srv.close();
  R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));const pass=R.filter(x=>x[1]).length;
  console.log(`\nUI TRUTH: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('UI HARNESS ERROR:',e&&e.stack||e);process.exit(3);});
