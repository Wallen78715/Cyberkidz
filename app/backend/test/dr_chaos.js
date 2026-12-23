/* KILL 06 (DR drill) + KILL 11 (chaos night) against the real stack */
const fs=require('fs');
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 /* seed controlled dataset */
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const M=(await call('POST','/api/auth/login',{role:'child',id:'C-MIA'})).j.token;
 await call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'mission',activityId:'DR-A1'},A);
 await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'DR-M1'},M);
 await call('POST','/api/memory',{item:'alex-dr-memory'},A);
 await call('POST','/api/gamestop/start',{wrapSeconds:90},A);
 await call('POST','/api/gamestop/rule',{school:{endsAt:'19:45'}},P,{'X-Step-Up':'4321'});
 await call('POST','/api/privacy/delete-child',{childId:'C-SAM'},P,{'X-Step-Up':'4321'});
 const expA=(await call('GET','/api/license/C-ALEX',null,P)).j;
 const expM=(await call('GET','/api/license/C-MIA',null,P)).j;
 const chain0=(await call('GET','/health')).j.ledger;
 t('seeded: chain ok',chain0.ok===true);
 console.log('EXPECTED: Alex ScamRadar='+expA.skills['Scam radar']+' Mia Privacy='+expM.skills['Privacy']+' Sam tombstoned · events='+chain0.length);
 fs.writeFileSync('/tmp/dr_expected.json',JSON.stringify({expA,expM,events:chain0.length}));
 /* chaos: event-write failure containment — storage vanishes (ENOENT; chmod is void under root) */
 fs.renameSync('data','data_gone');
 const evFail=await call('POST','/api/events',{type:'CHAOS',idem:'CH-1',payload:{}},A);
 t('ledger write failure → contained 5xx, no crash',evFail.s>=500);
 fs.renameSync('data_gone','data');
 t('server alive after write failure',(await call('GET','/health')).j.ok===true);
 /* chaos: ledger corruption detected honestly */
 fs.appendFileSync('data/ledger.ndjson','{"tampered":"line"}\n');
 const h2=(await call('GET','/health')).j;
 t('tampered ledger → chain reports NOT ok (honest degraded)',h2.ledger.ok===false);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 console.log('PHASE1 '+(R.every(x=>x[1])?'OK':'FAIL'));
 process.exit(R.every(x=>x[1])?0:1);
})();
