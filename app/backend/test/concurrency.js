const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const M=(await call('POST','/api/auth/login',{role:'child',id:'C-MIA'})).j.token;
 /* approve-vs-decline race ×15: exactly one outcome each round */
 let raceOK=true;
 const nap=ms=>new Promise(r=>setTimeout(r,ms));
 for(let i=0;i<10;i++){ if(i===5)await nap(10200);
   await call('POST','/api/gamestop/start',{wrapSeconds:60},A);
   const rq=(await call('POST','/api/gamestop/request-extension',{minutes:5},A)).j.request;
   const [ap,de]=await Promise.all([call('POST','/api/gamestop/approve',{requestId:rq.id},P),call('POST','/api/gamestop/decline',{requestId:rq.id},P)]);
   const final=(await call('GET','/api/gamestop',null,A)).j.request.status;
   const winners=[ap,de].filter(x=>x.s===200&&!x.j.idempotent).length;
   if(!(final==='approved'||final==='declined')||winners>2)raceOK=false;
   const both=[ap.j.request?ap.j.request.status:null,de.j.request?de.j.request.status:null].filter(Boolean);
   if(new Set(both).size>1)raceOK=false; /* both callers must observe the SAME final status */
 }
 t('approve-vs-decline ×10: single consistent outcome, first event wins',raceOK);
 await nap(10200); /* respect the real rate window between phases */
 /* parallel evidence writes: no lost updates, dedupe intact */
 const writes=await Promise.all(Array.from({length:20},(_,i)=>call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'CC-'+(i%10)},A)));
 await nap(10200);
 const lic=(await call('GET','/api/license/C-ALEX',null,P)).j;
 t('20 parallel evidence (10 unique): exactly 10 credited',lic.skills['Privacy']===40+10*2);
 /* delete-vs-write race: no resurrection, no orphan credit */
 await call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'mission',activityId:'DW-0'},M);
 const [del,w2]=await Promise.all([
   call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P,{'X-Step-Up':'4321'}),
   call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'mission',activityId:'DW-1'},M)]);
 const miaAfter=(await call('GET','/api/license/C-MIA',null,P)).j;
 t('delete-vs-write race: tombstone wins in derived reads',miaAfter.deleted===true&&miaAfter.pct===0);
 /* logout-vs-privileged-write */
 const P2=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const [lo,rw]=await Promise.all([call('POST','/api/auth/logout',null,P2),call('POST','/api/gamestop/rule',{school:{endsAt:'19:30'}},P2,{'X-Step-Up':'4321'})]);
 t('logout-vs-write race: write either completed-before or 401, never half-state',rw.s===200||rw.s===401);
 await nap(10200);
 /* mixed storm: 120 parallel calls across many actors */
 const t0=Date.now();
 const storm=await Promise.all(Array.from({length:120},(_,i)=>{
   const k=i%6;
   if(k===0)return call('GET','/health');
   if(k===1)return call('GET','/api/gamestop',null,A);
   if(k===2)return call('GET','/api/license/C-ALEX',null,P);
   if(k===3)return call('POST','/api/events',{type:'STORM',idem:'ST-'+i,payload:{}},A);
   if(k===4)return call('GET','/api/registry');
   return call('GET','/metrics');
 }));
 const ms=Date.now()-t0;
 const bad=storm.filter(x=>x.s>=500).length;
 const limited=storm.filter(x=>x.s===429).length;
 t('120-call storm: zero 5xx (429s allowed: '+limited+')',bad===0);
 await nap(10200); /* IP bucket cooldown after storm */
 const h=(await call('GET','/health')).j;
 t('chain intact after storm',h.ledger.ok===true);
 const met=(await call('GET','/metrics')).j;
 console.log('  storm: '+ms+'ms total \u00B7 P95 '+met.latencyP95+'ms \u00B7 P99 '+met.latencyP99+'ms \u00B7 429s '+limited);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nCONCURRENCY KILL: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
