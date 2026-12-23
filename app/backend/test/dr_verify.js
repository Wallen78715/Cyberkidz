/* post-restore verification: recompute authoritative state, compare to expected */
const fs=require('fs');
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const exp=JSON.parse(fs.readFileSync('/tmp/dr_expected.json','utf8'));
 const h=(await call('GET','/health')).j; /* read chain BEFORE our own logins append auth events */
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 t('restored chain verifies',h.ledger.ok===true);
 t('event count matches expected',require('fs').readFileSync(require('path').join(__dirname,'..','data','ledger.ndjson'),'utf8').trim().split('\n').filter(Boolean).length===exp.events); /* H-1: operator count from the ledger, not /health */
 const a=(await call('GET','/api/license/C-ALEX',null,P)).j;
 const m=(await call('GET','/api/license/C-MIA',null,P)).j;
 t('Alex license identical after DR',JSON.stringify(a)===JSON.stringify(exp.expA));
 t('Mia license identical after DR',JSON.stringify(m)===JSON.stringify(exp.expM));
 const sam=(await call('GET','/api/license/C-SAM',null,P)).j;
 t('Sam tombstone survives DR (resurrection blocked)',sam.deleted===true&&sam.pct===0);
 t('cross-child isolation survives DR',(await call('GET','/api/memory/C-MIA',null,A)).s===403);
 const ex=(await call('POST','/api/privacy/export',{},P)).j;
 t('export after DR excludes deleted child',!ex.children.some(c=>c.id==='C-SAM'));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 console.log('DR VERIFY '+(R.every(x=>x[1])?'ALL PASS':'FAILURES'));
 process.exit(R.every(x=>x[1])?0:1);
})();
