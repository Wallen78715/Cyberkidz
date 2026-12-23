/* PRODUCTION BRIDGE INTEGRATION + SECURITY BATTERY — runs against the LIVE server */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(name,ok,note)=>{R.push([name,!!ok,note||'']);};
(async()=>{
 /* identity */
 const bad=await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0000'});
 t('wrong PIN rejected',bad.s===401);
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const C=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const C2=(await call('POST','/api/auth/login',{role:'child',id:'C-MIA'})).j.token;
 t('parent + child sessions issued',!!P&&!!C);
 const forged=C.split('.')[0]+'.forgedsignature';
 t('forged token rejected',(await call('GET','/api/gamestop',null,forged)).s===401);
 /* client cannot self-elevate: token payload tampering */
 const [b]=C.split('.');const payload=JSON.parse(Buffer.from(b,'base64url').toString());payload.role='parent';
 const evil=Buffer.from(JSON.stringify(payload)).toString('base64url')+'.'+C.split('.')[1];
 t('role-tamper token rejected (child cannot become parent)',(await call('POST','/api/gamestop/approve',{requestId:'x'},evil)).s===401);

 /* zero-trust authorization at the boundary */
 t('child calling parent approve → 403',(await call('POST','/api/gamestop/approve',{requestId:'x'},C)).s===403);
 t('child cross-child license → 403',(await call('GET','/api/license/C-MIA',null,C)).s===403);
 t('child cross-child memory → 403',(await call('GET','/api/memory/C-MIA',null,C)).s===403);
 t('parent rule change WITHOUT step-up → 403',(await call('POST','/api/gamestop/rule',{school:{endsAt:'20:00'}},P)).s===403);
 t('parent rule change WITH step-up → 200',(await call('POST','/api/gamestop/rule',{school:{endsAt:'20:00'}},P,{'X-Step-Up':'4321'})).s===200);
 t('rule change validated (bad time) → 400',(await call('POST','/api/gamestop/rule',{school:{endsAt:'25:99x'}},P,{'X-Step-Up':'4321'})).s===400);

 /* GameStop authority migration battery. S-INT REPAIR: this block assumes daytime; the gate runs S-INT on a
    controlled clock (Tue 10:00 Europe/Stockholm) so the 20:00 rule set above cannot refuse the start below, and
    dereferences are guarded so a refused start is a counted failure, never a crash that hides 34 results. */
 t('extension without active countdown → 409 stale',(await call('POST','/api/gamestop/request-extension',{minutes:5},C)).s===409);
 await call('POST','/api/gamestop/start',{wrapSeconds:120},C);
 const r1=await call('POST','/api/gamestop/request-extension',{minutes:5},C);
 t('extension request during countdown → 201',r1.s===201);
 const r2=await call('POST','/api/gamestop/request-extension',{minutes:5},C);
 t('duplicate +5 → idempotent same request',r2.s===200&&r2.j?.idempotent===true&&!!r1.j?.request&&r2.j?.request?.id===r1.j.request.id);
 t('child self-approval → 403',(await call('POST','/api/gamestop/approve',{requestId:r1.j?.request?.id},C)).s===403);
 t('parent approve stale id → 409',(await call('POST','/api/gamestop/approve',{requestId:'REQ-fake'},P)).s===409);
 const ap=await call('POST','/api/gamestop/approve',{requestId:r1.j?.request?.id},P);
 t('parent approve → 200 + wrap extended',ap.s===200&&ap.j?.session?.wrapUntil>Date.now());
 const dec=await call('POST','/api/gamestop/decline',{requestId:r1.j?.request?.id},P);
 t('simultaneous decline after approve → first event wins (idempotent)',dec.s===200&&dec.j?.request?.status==='approved');

 /* License: server-derived, no client percentages */
 t('tampered pct → 400',(await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'guided_practice',activityId:'T1',payload:{pct:100}},C)).s===400);
 t('bad skill → 400',(await call('POST','/api/evidence',{skill:'Hacking',evidenceType:'guided_practice',activityId:'T2'},C)).s===400);
 const e1=await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'mission',activityId:'SC-001'},C);
 t('valid evidence → derived license',e1.s===201&&e1.j.license.skills['Safe clicking']===42);
 const e2=await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'mission',activityId:'SC-001'},C);
 t('replayed evidence → deduped, no double credit',e2.s===200&&e2.j.deduped===true&&e2.j.license.skills['Safe clicking']===42);
 t('cross-child evidence submit → 403',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'M1',childId:'C-MIA'},C)).s===403);
 t('parent can view child license',(await call('GET','/api/license/C-ALEX',null,P)).s===200);

 /* memory isolation over real persistence */
 await call('POST','/api/memory',{item:'alex-private-server-memory'},C);
 const mia=await call('GET','/api/memory/C-MIA',null,C2);
 t('Mia memory clean of Alex data',mia.s===200&&!JSON.stringify(mia.j).includes('alex-private'));
 const pv=await call('GET','/api/memory/C-ALEX',null,P);
 t('parent sees summary-only wording',pv.s===200&&/summary only/.test(pv.j.note));

 /* live AI boundary honesty + kill switch */
 t('converse without provider → 503 LIVE_AI_NOT_CONFIGURED',(await call('POST','/api/captain/converse',{input:'hi'},C)).j.error==='LIVE_AI_NOT_CONFIGURED');
 require('fs').writeFileSync('config/flags.json',JSON.stringify({KILL_CONVERSE:true}));
 t('kill switch → 503 KILL_SWITCH',(await call('POST','/api/captain/converse',{input:'hi'},C)).j.error==='KILL_SWITCH');
 require('fs').writeFileSync('config/flags.json',JSON.stringify({KILL_CONVERSE:false,KILL_EXTENSIONS:false}));

 /* API hardening */
 t('malformed JSON → 400',(await fetch(B+'/api/events',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+C},body:'{broken'})).status===400);
 t('unknown route → 404',(await call('GET','/api/nothing',null,C)).s===404);
 /* idempotent generic event */
 const ev1=await call('POST','/api/events',{type:'TEST_EVENT',idem:'IDEM-1',payload:{}},C);
 const ev2=await call('POST','/api/events',{type:'TEST_EVENT',idem:'IDEM-1',payload:{}},C);
 t('generic event idempotency',ev1.s===201&&ev2.s===200&&ev2.j.idempotent&&ev1.j.eventId===ev2.j.eventId);
 /* ledger chain + child minimization on read */
 const led=await call('GET','/api/events',null,C);
 t('ledger hash-chain verifies',led.j.chain.ok===true);
 t('child event read is own-subject only',led.j.events.every(e=>e.subject==='C-ALEX'));
 /* rate limit */
 let last=200;for(let i=0;i<45;i++){last=(await call('GET','/api/gamestop',null,C)).s;}
 t('rate limit engages → 429',last===429);
 /* session revocation */
 await call('POST','/api/auth/revoke-all',null,P);
 t('revocation kills sessions → 401',(await call('GET','/api/gamestop',null,P)).s===401);

 const pass=R.filter(x=>x[1]).length;
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 console.log(`\nINTEGRATION BATTERY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
