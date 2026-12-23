/* §038 + CK-D4 regression — restart must not fabricate completion */
const fs=require('fs');
const B='http://localhost:8787';
const c=async(m,p,b,t,h)=>{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});let j=null;try{j=await r.json()}catch(e){};return{s:r.status,j}};
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const mode=process.argv[2];
 const P=(await c('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await c('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 if(mode==='seed'){
   await c('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A);
   await c('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},A);
   await c('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'RI-1'},A);
   await c('POST','/api/privacy/delete-child',{childId:'C-SAM'},P,{'X-Step-Up':'4321'});
   const lic=(await c('GET','/api/license/C-ALEX',null,P)).j;
   fs.writeFileSync('/tmp/ri_pre.json',JSON.stringify(lic));
   console.log('seeded · ScamRadar='+lic.skills['Scam radar']);process.exit(0);}
 const pre=JSON.parse(fs.readFileSync('/tmp/ri_pre.json','utf8'));
 const h=(await c('GET','/health')).j;
 t('chain intact after restart',h.ledger.ok===true);
 t('licence identical after restart',JSON.stringify((await c('GET','/api/license/C-ALEX',null,P)).j)===JSON.stringify(pre));
 t('CK-D4: completed mission cannot be replayed after restart',(await c('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A)).s===409);
 t('CK-D4: client evidence activityId cannot be re-credited after restart',(await c('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'RI-1'},A)).j.deduped===true);
 t('licence unchanged by both replay attempts',JSON.stringify((await c('GET','/api/license/C-ALEX',null,P)).j)===JSON.stringify(pre));
 t('deleted child not resurrected by restart',(await c('GET','/api/license/C-SAM',null,P)).j.deleted===true);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nRESTART INTEGRITY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
