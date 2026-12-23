/* S-H1 — /health exposes only what its audience (liveness/readiness probes) needs. It used to publish the aggregate
   ledger size (every family's activity volume, watchable in real time), the software version, the environment and the
   configuration state of AI/voice providers to any unauthenticated caller. Operators count events on the host
   (scripts/verify_ledger.js); the UI's capability truth comes from /status. */
'use strict';
const B='http://localhost:8787';
const call=async(m,p,b,tok)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{})},body:b?JSON.stringify(b):undefined});
  let j=null,txt='';try{txt=await r.text();j=JSON.parse(txt);}catch(e){}return{s:r.status,j,txt};}catch(e){return{s:0,j:null,txt:''};}};
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const h0=await call('GET','/health');
 t('PC /health still answers liveness and honest readiness (ok, alive, ledger.ok)',h0.s===200&&h0.j?.ok===true&&h0.j?.alive===true&&h0.j?.ledger?.ok===true);
 t('/health carries exactly {ok, alive, ledger:{ok}} — nothing else',!!h0.j&&JSON.stringify(Object.keys(h0.j).sort())==='["alive","ledger","ok"]'&&JSON.stringify(Object.keys(h0.j.ledger||{}))==='["ok"]');
 t('no aggregate ledger size, version, environment or provider configuration is published',!/length|version|bridge-|"env"|liveAI|voice|CONFIGURED/i.test(h0.txt));
 const C=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j?.token;
 for(let i=0;i<3;i++)await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'H1-'+i},C);
 t('family activity leaves no trace in /health (byte-identical before and after)',!!C&&(await call('GET','/health')).txt===h0.txt);
 t('PC the UI still gets truthful environment and capability state from /status',(await call('GET','/status')).j?.capabilities!=null);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;console.log(`\nHEALTH EXPOSURE: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('HARNESS ERROR:',e&&e.stack||e);process.exit(3);});
