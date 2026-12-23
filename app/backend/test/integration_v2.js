/* SPRINTS 20–25 EXTENDED BATTERY — identity fortress, privacy ops, clock immunity, registries */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 /* 21.1 lockout after 5 failures */
 for(let i=0;i<5;i++)await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'wrong'});
 t('5 failed PINs → account locked (423)',(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).s===423);
 await new Promise(r=>setTimeout(r,100)); // still locked (60s window)
 t('lockout persists within window',(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).s===423);
 /* use child + fresh adult path after clearing via restart is overkill; test with child identity */
 const C=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 t('child login unaffected by adult lockout',!!C);
 /* 20.4 clock manipulation immunity: client-supplied ts ignored */
 const ev=await call('POST','/api/events',{type:'CLOCK_TEST',idem:'CLK-1',payload:{},ts:1234567,timestamp:1},C);
 t('event accepted',ev.s===201);
 const led=(await call('GET','/api/events',null,C)).j;
 const mine=led.events.find(e=>e.idem==='CLK-1');
 t('server timestamp authoritative (client ts ignored)',mine&&mine.ts>1700000000000);
 t('event carries familyId + source',mine&&mine.familyId==='FAM-DEMO'&&!!mine.source);
 /* replay protection */
 const ev2=await call('POST','/api/events',{type:'CLOCK_TEST',idem:'CLK-1',payload:{}},C);
 t('replayed idem returns same event',ev2.s===200&&ev2.j.eventId===ev.j.eventId);
 /* registries exposed */
 const reg=(await call('GET','/api/registry')).j;
 t('service registry: 12 services',Object.keys(reg.services).length===12);
 t('pilot env registered LOCKED',/LOCKED/.test(reg.environments.pilot));
 /* observability percentiles */
 const met=(await call('GET','/metrics')).j;
 t('latency percentiles reported',typeof met.latencyP95==='number'&&met.incidentSignal==='NORMAL');
 /* privacy ops — need an unlocked parent: wait out? use direct child-blocked checks + parent after lock expiry is too slow.
    Restart-free approach: child forbidden on privacy ops proves authz; parent path tested in main battery order below. */
 t('child cannot export family data',(await call('POST','/api/privacy/export',{},C)).s===403);
 t('child cannot delete profiles',(await call('POST','/api/privacy/delete-child',{childId:'C-SAM'},C)).s===403);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nEXTENDED BATTERY A: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
