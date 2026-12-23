/* Privacy ops with fresh (unlocked) server state: export, delete-child, tombstone, resurrection block */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const S=(await call('POST','/api/auth/login',{role:'child',id:'C-SAM'})).j.token;
 await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'M-SAM-1'},S);
 await call('POST','/api/memory',{item:'sam-private-note'},S);
 const ex=await call('POST','/api/privacy/export',{},P);
 t('parent export → 200 machine-readable',ex.s===200&&Array.isArray(ex.j.children));
 t('export excludes conversation content',!JSON.stringify(ex.j).includes('sam-private-note'));
 t('delete without step-up → 403',(await call('POST','/api/privacy/delete-child',{childId:'C-SAM'},P)).s===403);
 const del=await call('POST','/api/privacy/delete-child',{childId:'C-SAM'},P,{'X-Step-Up':'4321'});
 t('delete with step-up → tombstone',del.s===200&&del.j.tombstone==='C-SAM');
 t('derived license after delete = 0 (tombstone respected)',del.j.derivedLicenseAfterDelete===0);
 t('zero residuals outside append-only ledger',del.j.residualsOutsideLedger===0);
 const lic=await call('GET','/api/license/C-SAM',null,P);
 t('deleted-data resurrection blocked in derived reads',lic.s===200&&lic.j.deleted===true&&lic.j.pct===0);
 const ex2=await call('POST','/api/privacy/export',{},P);
 t('export no longer lists deleted child',!ex2.j.children.some(c=>c.id==='C-SAM'));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nPRIVACY OPS BATTERY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
