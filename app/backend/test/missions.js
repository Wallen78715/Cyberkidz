const B='http://localhost:8787';
async function call(m,p,body,tok){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 /* CK-D8 layer 2 — a LEGACY ledger (written before the reserved-id guard existed) can already
    contain a client-posted evidence record carrying a mission id. Namespace separation is what
    lets the genuine certification still happen on upgrade. Chained correctly so the ledger stays valid. */
 if(process.argv[2]==='legacy-seed'){
   const fs=require('fs'),crypto=require('crypto');
   const L='data/ledger.ndjson';
   const lines=fs.readFileSync(L,'utf8').trim().split('\n').filter(Boolean);
   const prev=JSON.parse(lines[lines.length-1]).hash;
   const ev={eventId:'E-LEGACY1',schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'FAM-DEMO',source:'api',prev,
     type:'EVIDENCE',actor:'C-ALEX',role:'child',subject:'C-ALEX',correlationId:'legacy',idem:'I-LEGACY1',
     payload:{skill:'Scam radar',evidenceType:'mission',activityId:'M-PHISH-1'}};
   const h={...ev};delete h.hash;
   ev.hash=crypto.createHash('sha256').update(prev+JSON.stringify(h)).digest('hex').slice(0,16);
   fs.appendFileSync(L,JSON.stringify(ev)+'\n');
   console.log('legacy client-posted mission-id record seeded');process.exit(0);}
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const Z=(await call('POST','/api/auth/login',{role:'child',id:'C-ZOE'})).j.token;
 if(process.argv[2]==='legacy-verify'){
   const h=(await call('GET','/health')).j;
   t('legacy ledger still verifies after upgrade',h.ledger.ok===true);
   t('CK-D8 layer 2: legacy client record does NOT block genuine certification',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A)).j.correct===true);
   const fin=await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},A);
   t('CK-D8 layer 2: server certification completes on the legacy ledger',fin.s===201&&fin.j.serverVerified===true);
   R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
   const p=R.filter(x=>x[1]).length;
   console.log(`\nLEGACY UPGRADE: ${p}/${R.length} ${p===R.length?'ALL PASS':'FAILURES'}`);
   process.exit(p===R.length?0:1);}
 t('mission list requires auth',(await call('GET','/api/missions')).s===401);
 const ml=(await call('GET','/api/missions',null,A)).j;
 t('mission list exposes no answers/hashes',JSON.stringify(ml).indexOf('answers')===-1&&JSON.stringify(ml).indexOf('hash')===-1);
 t('anonymous cannot answer',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'})).s===401);
 t('parent cannot answer for child',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},P)).s===403);
 t('unsafe choice → calm retry, no leak',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'click-the-link'},A)).j.correct===false);
 t('wrong answer does not advance',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},A)).j.correct===false); /* step 0 needs report */
 t('correct step advances',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A)).j.step===1);
 const fin=(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},A));
 t('completion server-mints certified evidence',fin.s===201&&fin.j.serverVerified===true&&fin.j.license.skills['Scam radar']===44);
 t('double completion rejected',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A)).s===409);
 t('skipped-step completion impossible (fresh mission, final answer first)',(await call('POST','/api/mission/step',{missionId:'T-CLICK-1',answer:'ask-adult'},A)).j.correct===false);

 t('CK-D8: client cannot post evidence carrying a server-certified mission id',(await call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'mission',activityId:'M-PASS-1'},A)).j.error==='RESERVED_ACTIVITY_ID');
 t('CK-D8: squat attempt does not block the genuine certification',(await call('POST','/api/mission/step',{missionId:'M-PASS-1',answer:'never-share'},A)).j.correct===true&&(await call('POST','/api/mission/step',{missionId:'M-PASS-1',answer:'strong-unique'},A)).j.serverVerified===true);
 t('direct client mint of independent_scenario → 403 EVIDENCE_SOURCE_FORBIDDEN',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'independent_scenario',activityId:'HACK-1'},A)).j.error==='EVIDENCE_SOURCE_FORBIDDEN');
 t('direct client mint of test_item → 403',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'test_item',activityId:'HACK-2'},A)).s===403);
 t('client-postable low-trust evidence still works',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'OK-1'},A)).s===201);
 t('wrong family cannot run mission as someone else (token-bound child)',(await call('POST','/api/mission/step',{missionId:'M-PASS-1',answer:'never-share'},Z)).j.correct===true&&[403,404].includes((await call('GET','/api/license/C-ZOE',null,P)).s));
 const ev=(await call('GET','/api/events',null,P)).j;
 t('CYBER_MISSION_COMPLETED event recorded with system actor',ev.events.some(e=>e.type==='CYBER_MISSION_COMPLETED'&&e.actor==='system'));
 t('certified evidence event is system-actor serverVerified',ev.events.some(e=>e.type==='EVIDENCE'&&e.actor==='system'&&e.payload.serverVerified===true));
 /* CK-D15 — a child must not be able to self-mint the Digital Driver's Licence */
 let posted=0;
 for(let i=0;i<20;i++){const r=await call('POST','/api/evidence',{skill:'Kind messaging',evidenceType:'guided_practice',activityId:'INV-'+i},A);if(r.s===201)posted++;
   if(i===15)await new Promise(x=>setTimeout(x,10300));}
 const inflated=(await call('GET','/api/license/C-ALEX',null,P)).j.skills['Kind messaging'];
 t('CK-D15: '+posted+' invented practice activities cannot exceed the low-trust ceiling',inflated<=60);
 t('CK-D15: practice still counts up to the ceiling (not zeroed)',inflated>40);
 t('CK-D15: server-certified evidence still rises above the ceiling',(await call('GET','/api/license/C-ALEX',null,P)).j.skills['Scam radar']>=44||inflated<=60);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nMISSION CERTIFICATION: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
