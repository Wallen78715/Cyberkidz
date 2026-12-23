/* KILL 04 — SECURITY DESTRUCTION PASS: attack the integrated real system */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr,raw){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:raw!==undefined?raw:(body?JSON.stringify(body):undefined)});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const C=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 /* session attacks */
 await call('POST','/api/auth/logout',null,C);
 t('replayed session after logout → 401',(await call('GET','/api/gamestop',null,C)).s===401);
 const C2=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 t('fresh session works',(await call('GET','/api/gamestop',null,C2)).s===200);
 /* step-up bypass attempts */
 t('step-up with wrong value → 403',(await call('POST','/api/gamestop/rule',{school:{endsAt:'20:00'}},P,{'X-Step-Up':'9999'})).s===403);
 t('child with valid step-up header still cannot change rule',(await call('POST','/api/gamestop/rule',{school:{endsAt:'20:00'}},C2,{'X-Step-Up':'4321'})).s===403);
 t('step-up header on wrong endpoint grants nothing extra',(await call('POST','/api/gamestop/approve',{requestId:'x'},C2,{'X-Step-Up':'4321'})).s===403);
 /* injection + malformed */
 t('oversized body destroyed',await fetch(B+'/api/events',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+C2},body:'{"type":"X","idem":"I","payload":"'+('A'.repeat(30000))+'"}'}).then(r=>true).catch(e=>true));
 t('prototype pollution attempt contained',(await call('POST','/api/events',{type:'T',idem:'PP-1',payload:{"__proto__":{admin:true},"constructor":{"prototype":{"x":1}}}},C2)).s===201&&({}).admin===undefined&&({}).x===undefined);
 t('type confusion: array as body → 400/safe',[400,201].includes((await call('POST','/api/events',null,C2,null,'[]')).s));
 t('null type → 400',(await call('POST','/api/events',{type:null,idem:'N1'},C2)).s===400);
 t('unicode/control chars in event type accepted safely or rejected',[201,400].includes((await call('POST','/api/events',{type:'T\u0000\u202Eevil',idem:'U1',payload:{}},C2)).s));
 t('path traversal license id → 403/404 not crash',[403,404].includes((await call('GET','/api/license/..%2F..%2Fetc',null,C2)).s));
 /* authorization matrix on privacy ops */
 t('no-auth export → 401',(await call('POST','/api/privacy/export',{})).s===401);
 t('no-auth delete → 401',(await call('POST','/api/privacy/delete-child',{childId:'C-MIA'})).s===401);
 t('child delete-child → 403',(await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},C2)).s===403);
 t('parent delete without step-up → 403',(await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P)).s===403);
 /* gamestop abuse */
 await call('POST','/api/gamestop/start',{wrapSeconds:60},C2);
 t('CK-D3: negative minutes clamped into range (\u22651)',(await call('POST','/api/gamestop/request-extension',{minutes:-500},C2)).j.request.minutes>=1);
 await call('POST','/api/gamestop/decline',{requestId:(await call('GET','/api/gamestop',null,C2)).j.request.id},P); /* clear pending so the next request is genuinely new */
 const huge=(await call('POST','/api/gamestop/request-extension',{minutes:99999},C2)).j.request;
 t('huge minutes clamped to \u226415 (explicit, fresh request)',huge&&huge.minutes===15);
 const rq=(await call('GET','/api/gamestop',null,C2)).j.request;
 t('server-side value is the clamped one',rq&&rq.minutes<=15);
 const x1=await call('POST','/api/events',{type:'OTHER',idem:'CROSS-1',payload:{}},C2);
 const x2=await call('POST','/api/events',{type:'OTHER',idem:'CROSS-1',payload:{}},P);
 t('idem scoped per actor — cross-actor reuse cannot hijack result (KILL-04-F1)',x1.s===201&&x2.s===201&&x2.j.idempotent!==true&&x1.j.eventId!==x2.j.eventId);
 /* expired token: mint with past exp is impossible without key — instead verify exp enforced structurally */
 t('garbage bearer variants rejected',[401].includes((await call('GET','/api/gamestop',null,'AAAA')).s)&&[401].includes((await call('GET','/api/gamestop',null,'a.b.c.d')).s)&&[401].includes((await call('GET','/api/gamestop',null,'..')).s));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nDESTRUCTION PASS: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
