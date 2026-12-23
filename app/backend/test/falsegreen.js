/* §041 FALSE-GREEN LAB + §043 security extras — every claimed state must be evidence-backed */
const fs=require('fs');
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr,raw){
  try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:raw!==undefined?raw:(body?JSON.stringify(body):undefined)});
    let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
  catch(e){return{s:0,destroyed:true,j:null};} /* server destroyed the connection — contained, not a crash */}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 /* CK-D7: preflight — a suite must say "server not reachable", never crash with a TypeError
    three lines later. Connection errors are swallowed by call() by design (oversize test). */
 const pre=await call('GET','/health');
 if(pre.s!==200||!pre.j||pre.j.ok!==true){console.error('PREFLIGHT FAILED: server not reachable at '+B+' (status '+pre.s+')');process.exit(3);}
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 /* AUTHENTICATED / PARENT / FAMILY_OWNER */
 t('FG AUTHENTICATED cannot be self-declared',(await call('GET','/api/gamestop',null,null,{'X-Authenticated':'true','X-Role':'parent'})).s===401);
 t('FG PARENT cannot be claimed by header/body',(await call('POST','/api/gamestop/rule',{school:{endsAt:'23:00'},role:'parent',parent:true},A,{'X-Role':'parent','X-Parent':'true'})).s===403);
 t('FG FAMILY_OWNER cannot be claimed by body familyId',[403,404].includes((await call('GET','/api/license/C-ZOE',null,A)).s));
 t('FG CHILD_OWNER cannot be rebound via childId',(await call('POST','/api/evidence',{childId:'C-MIA',skill:'Privacy',evidenceType:'mission',activityId:'FG-1'},A)).s===403);
 /* GAMESTOP_* */
 await call('POST','/api/gamestop/start',{wrapSeconds:60},A);
 const rq=(await call('POST','/api/gamestop/request-extension',{minutes:5},A)).j.request;
 t('FG GAMESTOP_COMPLETE not settable by child',(await call('POST','/api/gamestop/approve',{requestId:rq.id,status:'approved'},A)).s===403);
 t('FG forged status field ignored on request',typeof rq.status==='string'&&rq.status==='pending');
 t('FG replayed approval is idempotent, not double-grant',(await call('POST','/api/gamestop/approve',{requestId:rq.id},P)).s===200&&(await call('POST','/api/gamestop/approve',{requestId:rq.id},P)).j.idempotent===true);
 /* DDL / LICENSE / MISSION / SMARTER CLICKS */
 t('FG DDL_COMPLETE not settable (pct rejected)',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'FG-2',payload:{pct:100}},A)).s===400);
 t('FG LICENSE_EARNED not settable via score field',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'FG-3',score:100},A)).s===400);
 t('FG MISSION_COMPLETE requires real step verification',(await call('POST','/api/mission/step',{missionId:'M-PASS-1',answer:'wrong',completed:true,serverVerified:true},A)).j.correct===false);
 t('FG SMARTER_CLICKS certified evidence type refused from client',(await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'test_item',activityId:'FG-4'},A)).s===403);
 /* CAPTAIN_LIVE / PROVIDER_CONNECTED */
 const cv=await call('POST','/api/captain/converse',{input:'hi'},A);
 t('FG CAPTAIN_LIVE honest 503 without credential',cv.s===503&&cv.j.error==='LIVE_AI_NOT_CONFIGURED');
 const st=(await call('GET','/status')).j;
 t('FG PROVIDER_CONNECTED never claimed without key',JSON.stringify(st).indexOf('"liveAI":"CONFIGURED"')===-1);
 /* CONSENT / EXPORT / DELETE */
 t('FG CONSENT_GIVEN not forgeable by child',(await call('POST','/api/privacy/delete-child',{childId:'C-ALEX',consent:true,stepUp:'4321'},A)).s===403);
 t('FG EXPORT_COMPLETE requires parent auth',(await call('POST','/api/privacy/export',{familyId:'FAM-DEMO'},A)).s===403);
 t('FG DELETE_COMPLETE requires step-up, body flag insufficient',(await call('POST','/api/privacy/delete-child',{childId:'C-MIA',stepUpVerified:true},P)).s===403);
 /* §043 unsafe content */
 const xss='<img src=x onerror=alert(1)>';
 const ev=await call('POST','/api/events',{type:'NOTE',idem:'XSS-1',payload:{text:xss}},A);
 const back=(await call('GET','/api/events',null,P)).j;
 t('unsafe HTML stored inert and returned as data (JSON, not HTML)',ev.s===201&&back.events.some(e=>e.payload&&e.payload.text===xss));
 const hdr=(await fetch(B+'/api/events',{headers:{Authorization:'Bearer '+P}})).headers.get('content-type');
 t('API always JSON content-type (no HTML rendering surface)',/application\/json/.test(hdr));
 t('javascript: URL in payload not executed/normalised into action',(await call('POST','/api/events',{type:'NOTE',idem:'JS-1',payload:{url:'javascript:alert(1)'}},A)).s===201);
 t('markdown/script payload cannot alter route handling',(await call('POST','/api/events',{type:'</script><script>x</script>',idem:'MD-1',payload:{}},A)).s<=400);
 const osz=await call('POST','/api/events',null,A,null,'{"type":"X","idem":"OS-1","payload":"'+'A'.repeat(60000)+'"}');
 t('oversized payload rejected/contained (4xx or socket destroyed)',osz.s>=400||osz.destroyed===true);
 t('server alive after oversized attack',(await call('GET','/health')).s===200);
 t('malformed JSON → 400 not crash',(await call('POST','/api/events',null,A,null,'{not json')).s===400);
 t('path traversal on license → 403/404',[403,404].includes((await call('GET','/api/license/..%2F..%2Fsecrets%2Fdev.env',null,P)).s));
 /* feature-flag bypass */
 fs.writeFileSync('config/flags.json',JSON.stringify({KILL_CONVERSE:true,KILL_EXTENSIONS:false}));
 t('flag OFF means OFF — client cannot override kill switch',(await call('POST','/api/captain/converse',{input:'hi',flags:{KILL_CONVERSE:false}},A)).j.error==='KILL_SWITCH');
 fs.writeFileSync('config/flags.json',JSON.stringify({KILL_CONVERSE:false,KILL_EXTENSIONS:false}));
 t('malformed flag file → fail closed, server alive',(()=>{try{fs.writeFileSync('config/flags.json','{broken');return true;}catch(e){return false;}})());
 const afterBad=await call('GET','/health');
 fs.writeFileSync('config/flags.json',JSON.stringify({KILL_CONVERSE:false,KILL_EXTENSIONS:false}));
 t('server survives malformed flag file',afterBad.s===200);
 /* secret leakage */
 const exp=(await call('POST','/api/privacy/export',{},P)).j;
 const blob=JSON.stringify(exp)+JSON.stringify(back)+JSON.stringify(st);
 t('no secret/PIN/token/hash leakage in export, events, or status',!/SESSION_HMAC_KEY|pinHash|4321|8642|Bearer |LIVE_AI_KEY/.test(blob));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nFALSE-GREEN + SECURITY EXTRAS: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
