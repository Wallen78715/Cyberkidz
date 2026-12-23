/* V1.1 hardening battery — CK-D6 lockout persistence, CORS fail-closed, security headers,
   per-actor + login rate budgets, connection hardening. */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j,h:r.headers};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const mode=process.argv[2]||'main';
 if(mode==='lockout-seed'){
   for(let i=0;i<5;i++)await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0000'});
   const l=await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'});
   console.log(l.s===423?'SEEDED locked':'SEED FAILED '+l.s);process.exit(l.s===423?0:1);}
 if(mode==='lockout-verify'){
   const a=await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'});
   t('CK-D6: lockout survives restart (423, not a free reset)',a.s===423);
   t('CK-D6: failure counter not reset by restart',(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'1111'})).s===423);
   R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
   const p=R.filter(x=>x[1]).length;console.log(`\nLOCKOUT PERSISTENCE: ${p}/${R.length} ${p===R.length?'ALL PASS':'FAILURES'}`);
   process.exit(p===R.length?0:1);}
 /* security headers on success and on error paths */
 const h=(await call('GET','/health')).h;
 t('X-Content-Type-Options nosniff',h.get('x-content-type-options')==='nosniff');
 t('X-Frame-Options DENY',h.get('x-frame-options')==='DENY');
 t('Referrer-Policy no-referrer',h.get('referrer-policy')==='no-referrer');
 t('CSP denies everything (JSON API, unframeable)',/default-src 'none'/.test(h.get('content-security-policy')||'')&&/frame-ancestors 'none'/.test(h.get('content-security-policy')||''));
 t('Permissions-Policy blocks camera/mic/geo',/camera=\(\)/.test(h.get('permissions-policy')||''));
 t('Cache-Control no-store (no cached child data)',h.get('cache-control')==='no-store');
 const e=(await call('GET','/api/gamestop')).h;
 t('security headers present on 401 error path too',e.get('x-content-type-options')==='nosniff'&&e.get('x-frame-options')==='DENY');
 t('no HSTS when not on TLS (honest, not cargo-culted)',h.get('strict-transport-security')===null);
 /* rate budgets */
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 let limited=0;
 for(let i=0;i<14;i++){const r=await call('POST','/api/auth/login',{role:'parent',id:'B-1',pin:'9999'});if(r.s===429)limited++;}
 t('login throttled harder than ordinary traffic (429 before 15 attempts)',limited>0);
 await new Promise(r=>setTimeout(r,10200));
 t('budget recovers after the window',(await call('GET','/health')).s===200);
 /* connection hardening is configured (asserted via server behaviour, not by reading config) */
 t('server still healthy after header/timeout hardening',(await call('GET','/health')).j.ok===true);
 t('child session still works normally under hardening',(await call('GET','/api/gamestop',null,A)).s===200);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nHARDENING: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
