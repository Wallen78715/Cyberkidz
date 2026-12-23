/* S-CSP — the strict client CSP, exercised on the REAL SERVED DOCUMENT (HTTP, not file://). Founder decision D-2(a)+D-3:
   hash-bound script and style blocks, no inline handlers, no inline style attributes, no third-party origins, no
   'unsafe-*'. Every attack below must be blocked AND reported by the browser under the directive that owns it. */
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {chromium}=require('playwright');
const ART=process.env.CK_CSP_ARTIFACT||path.join(__dirname,'..','..','client','cyberkidz-v24-slc.html');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const doc=fs.readFileSync(ART,'utf8');
const h=x=>"'sha256-"+crypto.createHash('sha256').update(x,'utf8').digest('base64')+"'";
(async()=>{
 const metas=[...doc.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g)].map(m=>m[1]);
 const pol=metas[0]||'';const dir=Object.fromEntries(pol.split(';').map(x=>x.trim().split(/\s+/)).filter(a=>a[0]).map(a=>[a[0],a.slice(1)]));
 t('exactly one CSP is carried by the document',metas.length===1);
 t('policy is strict: default-src none; no unsafe-*; no wildcard; no third-party host',/^default-src 'none'/.test(pol)&&!/unsafe-|\*/.test(pol)&&(pol.match(/https?:\/\/[^\s;]+/g)||[]).every(u=>u==='http://localhost:8787'));
 t('base-uri, form-action, object-src, frame-src, worker-src, manifest-src and font-src are none',['base-uri','form-action','object-src','frame-src','worker-src','manifest-src','font-src'].every(k=>JSON.stringify(dir[k])==='["\'none\'"]'));
 const sc=[...doc.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]),st=[...doc.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(m=>m[1]);
 t('every script and style block is bound by its exact hash (and nothing else is allowed)',sc.length===1&&JSON.stringify(dir['script-src'])===JSON.stringify(sc.map(h))&&st.every(x=>(dir['style-src']||[]).includes(h(x)))&&(dir['style-src']||[]).every(x=>st.map(h).includes(x)));
 const srv=http.createServer((q,r)=>{r.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(ART).pipe(r);});
 await new Promise(r=>srv.listen(8791,r));
 const b=await chromium.launch();const p=await b.newPage();const errs=[];
 p.on('pageerror',e=>errs.push(e.message));
 await p.addInitScript(()=>{window.__v=[];document.addEventListener('securitypolicyviolation',e=>window.__v.push({d:e.effectiveDirective,u:e.blockedURI}));});
 await p.goto('http://localhost:8791/',{waitUntil:'load'});await p.waitForTimeout(1500);
 const s0=await p.evaluate(()=>({v:window.__v.length,sc:window.__CK_CSP_SELFCHECK,on:[...document.querySelectorAll('*')].reduce((n,el)=>n+[...el.attributes].filter(a=>/^on/i.test(a.name)).length,0),act:document.querySelectorAll('[data-on-click],[data-on-keydown]').length}));
 t('clean load of the served document: zero violations, zero page errors',s0.v===0&&errs.length===0);
 t('startup self-check passes (no inline handler, no dead static action) — '+(s0.sc?s0.sc.staticActions:0)+' static actions',!!s0.sc&&s0.sc.ok===true&&s0.on===0);
 /* ── attacks: each must not execute and must be reported under its owning directive ── */
 const attack=async(name,fn,want)=>{await p.evaluate(()=>{window.__v=[];window.__pwn=false;});const r=await p.evaluate(fn).catch(e=>'threw:'+e.message);await p.waitForTimeout(150);
   const v=await p.evaluate(()=>window.__v.map(x=>x.d));const pwn=await p.evaluate(()=>!!window.__pwn);await p.evaluate(()=>{window.__pwn=false;});
   t('ATTACK '+name+' → blocked'+(want?' and reported as '+want:''),!pwn&&(!want||v.includes(want)));};
 await attack('injected inline <script>',()=>{const s=document.createElement('script');s.textContent='window.__pwn=true';document.body.appendChild(s);},'script-src-elem');
 await attack('injected <img onerror> via an HTML sink',()=>{const d=document.createElement('div');d.innerHTML='<img src="data:," onerror="window.__pwn=true">';document.body.appendChild(d);},'script-src-attr');
 await attack('injected inline onclick, then clicked',()=>{const d=document.createElement('div');d.innerHTML='<button id="x1" onclick="window.__pwn=true">x</button>';document.body.appendChild(d);document.getElementById('x1').click();},'script-src-attr');
 await attack('javascript: URL navigation',()=>{const a=document.createElement('a');a.href='javascript:window.__pwn=true';document.body.appendChild(a);a.click();},'script-src-elem');
 await attack('script from an unexpected origin',()=>{const s=document.createElement('script');s.src='https://evil.example/x.js';document.body.appendChild(s);},'script-src-elem');
 await attack('data: script',()=>{const s=document.createElement('script');s.src='data:text/javascript,window.__pwn=true';document.body.appendChild(s);},'script-src-elem');
 /* CDP-evaluated code may run eval even under CSP (Runtime allowUnsafeEvalBlockedByCSP), so the attempt must come from a
    page task — exactly where injected code would run. */
 await p.evaluate(()=>{window.__pwn=false;window.__v=[];window.__ev={};
   setTimeout(()=>{try{eval('window.__pwn=true');window.__ev.eval='ran';}catch(e){window.__ev.eval=e.name;}
     try{new Function('window.__pwn=true')();window.__ev.fn='ran';}catch(e){window.__ev.fn=e.name;}
     setTimeout('window.__pwn=true',0);},0);});
 await p.waitForTimeout(300);
 const ev=await p.evaluate(()=>({...window.__ev,pwn:!!window.__pwn,v:window.__v.map(x=>x.d)}));await p.evaluate(()=>{window.__pwn=false;});
 t('ATTACK eval, new Function and a string timer from a page task → refused (EvalError), nothing executed, reported as script-src',ev.eval==='EvalError'&&ev.fn==='EvalError'&&!ev.pwn&&ev.v.includes('script-src'));
 await attack('connection to an unexpected origin',()=>fetch('https://evil.example/steal').catch(()=>0),'connect-src');
 await attack('<base> hijack',()=>{const b=document.createElement('base');b.href='https://evil.example/';document.head.appendChild(b);},null);
 const baseOk=await p.evaluate(()=>document.baseURI.startsWith('http://localhost:8791'));t('ATTACK <base> hijack → document base unchanged',baseOk);
 await attack('<object> plugin',()=>{const o=document.createElement('object');o.data='data:application/x-shockwave-flash,x';document.body.appendChild(o);},'object-src');
 await attack('frame embedding',()=>{const f=document.createElement('iframe');f.src='data:text/html,<b>x</b>';document.body.appendChild(f);},'frame-src');
 await attack('worker from data:',()=>{try{new Worker('data:text/javascript,postMessage(1)');}catch(e){}},'worker-src');
 const styleAtk=await p.evaluate(()=>{window.__v=[];const s=document.createElement('style');s.textContent='body{outline:7px solid rgb(1,2,3)!important}';document.head.appendChild(s);
   const d=document.createElement('div');d.innerHTML='<p id="sa" style="color:rgb(1,2,3)">x</p>';document.body.appendChild(d);
   return {outline:getComputedStyle(document.body).outlineColor,color:getComputedStyle(document.getElementById('sa')).color};});
 await p.waitForTimeout(150);const sv=await p.evaluate(()=>window.__v.map(x=>x.d));
 t('ATTACK injected <style> block → not applied, reported as style-src-elem',styleAtk.outline!=='rgb(1, 2, 3)'&&sv.includes('style-src-elem'));
 t('ATTACK injected style attribute → not applied, reported as style-src-attr',styleAtk.color!=='rgb(1, 2, 3)'&&sv.includes('style-src-attr'));
 /* ── no dead buttons: every actionable control reachable at load dispatches to a registered action ── */
 await p.goto('http://localhost:8791/',{waitUntil:'load'});await p.waitForTimeout(800);errs.length=0;
 const sweep=await p.evaluate(()=>{if(typeof CK_CSP==='undefined')return {n:0,dispatched:0,missing:0,disabled:0,faults:['CSP runtime did not run (script blocked or absent)']}; /* never crash: a blocked script is a counted failure */
   const n=document.querySelectorAll('[data-on-click]').length;let dispatched=0,missing=0;
   let disabled=0;for(let i=0;i<n;i++){const el=document.querySelectorAll('[data-on-click]')[i];if(!el){missing++;continue;}
     if(el.disabled===true){disabled++;continue;} /* a disabled button fires no click in any build */
     const d0=CK_CSP.dispatched;try{el.click();}catch(e){}if(CK_CSP.dispatched>d0)dispatched++;}
   return {n,dispatched,missing,disabled,faults:CK_CSP.faults.slice(0,5)};});
 t('no dead buttons: every enabled click control reachable at load ('+sweep.dispatched+' of '+sweep.n+'; '+sweep.disabled+' disabled, '+sweep.missing+' re-rendered away) dispatches to a registered action; no CSP fault',
   sweep.n>=180&&sweep.dispatched===sweep.n-sweep.disabled-sweep.missing&&sweep.missing<=sweep.n/10&&sweep.faults.length===0);
 t('no page error comes from the CSP runtime ('+errs.length+' out-of-context app errors; the pre-CSP baseline raises the same ones, see evidence/csp/CSP-MIGRATION-EQUIVALENCE.json)',!errs.some(m=>/ck\$|CK CSP|CK_ACT|data-css/.test(m)));
 await b.close();srv.close();
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;console.log(`\nSTRICT CSP: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('CSP HARNESS ERROR:',e&&e.stack||e);process.exit(3);});
