/* CK-HARDEN-02 §043 §044 §045 §060 §061 §062 §065 §067 — redaction, enumeration, timing, durability */
const B='http://localhost:8787';
const fs=require('fs');
async function call(m,p,body,tok,hdr){try{
  const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});
  let j=null,txt='';try{txt=await r.text();j=JSON.parse(txt);}catch(e){}
  return{s:r.status,j,txt};}catch(e){return{s:0,j:null,txt:''};}}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const ms=async f=>{const a=process.hrtime.bigint();await f();return Number(process.hrtime.bigint()-a)/1e6;};
(async()=>{
 const pre=await call('GET','/health');
 if(pre.s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;

 /* §065 health vs readiness */
 t('§065 /ready exists and reports the composite',(await call('GET','/ready')).j.readiness.SERVICE_READY===true);
 t('§065 /health reports liveness separately from readiness',(await call('GET','/health')).j.alive===true);

 /* §043 ERROR REDACTION — every meaningful error class */
 const errs=[await call('GET','/api/license/C-ZOE',null,P),await call('POST','/api/evidence',{},A),
   await call('GET','/api/gamestop'),await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P),
   await call('GET','/api/license/%2e%2e%2fsecrets',null,P),await call('POST','/api/events',null,A,null),
   await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0000'}),await call('GET','/nope')];
 const blob=errs.map(e=>e.txt).join('\n');
 t('§043 no stack traces in any error response',!/\bat [A-Za-z_$]+ \(|node:internal|\.js:\d+:\d+/.test(blob));
 t('§043 no filesystem paths leaked',!/\/home\/|\/mnt\/|ROOT|__dirname/.test(blob));
 t('§043 no secret material leaked (hash, HMAC, PIN, token)',!/pinHash|SESSION_HMAC|[0-9a-f]{32,}|4321|8642/.test(blob));
 t('§043 no raw database records in errors',!/ledger|eventId|prev"|schemaVersion/.test(blob));
 t('§043 errors are structured codes plus a correlation id, nothing more',errs.filter(e=>e.j&&e.j.error).every(e=>Object.keys(e.j).every(k=>['error','correlationId'].includes(k))));

 /* §044 ENUMERATION — existence must not leak through status, body or headers */
 const foreignChild=await call('GET','/api/license/C-ZOE',null,P);
 const nonexistent=await call('GET','/api/license/C-NOPE-NEVER',null,P);
 t('§044 foreign-family child and nonexistent child are indistinguishable in status',foreignChild.s===nonexistent.s);
 t('§044 ...and in body (bar the correlation id)',(foreignChild.j&&foreignChild.j.error)===(nonexistent.j&&nonexistent.j.error));
 const realParentWrong=await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0001'});
 const fakeParent=await call('POST','/api/auth/login',{role:'parent',id:'A-NOBODY',pin:'0001'});
 t('§044 valid vs invalid parent id indistinguishable on failed login',realParentWrong.s===fakeParent.s&&JSON.stringify(realParentWrong.j&&realParentWrong.j.error)===JSON.stringify(fakeParent.j&&fakeParent.j.error));
 t('§044 deleted child does not reveal deletion to a non-owner',(await call('GET','/api/license/C-SAM',null,A)).s===403);

 /* §045 TIMING SANITY — gross avoidable differences only, no side-channel certification claimed */
 const warm=async()=>{for(let i=0;i<3;i++)await call('GET','/health');};
 await warm();
 let tw=0,tf=0;
 for(let i=0;i<6;i++){tw+=await ms(()=>call('GET','/api/license/C-ALEX',null,'not-a-valid-token'));
   tf+=await ms(()=>call('GET','/api/license/C-ALEX',null,'a.b'));}
 const ratio=Math.max(tw,tf)/Math.max(1,Math.min(tw,tf));
 t('§045 invalid-token shapes do not differ grossly in time (<5x)',ratio<5||console.log('  timing ratio',ratio.toFixed(2))||false);

 /* §061 WRITE FAILURE — no success claimed without durable commit */
 fs.renameSync('data','data_gone');
 const w=await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'WF-1'},A);
 t('§061 state change during storage failure does NOT return success',w.s>=500);
 t('§061 failure is honest, not a silent no-op with 200',w.s!==200&&w.s!==201);
 /* §062 READ-ONLY / persistence unavailable */
 const rd=await call('GET','/health');
 t('§062 health reports the persistence problem rather than pretending',rd.j.ok===false);
 t('§062 readiness refuses traffic while persistence is unavailable',(await call('GET','/ready')).s===503);
 fs.renameSync('data_gone','data');
 t('§062 recovery is automatic once persistence returns',(await call('GET','/ready')).s===200);
 /* the write that failed must not have been credited */
 t('§061 the failed write left no credit behind',!JSON.stringify((await call('GET','/api/license/C-ALEX',null,P)).j).includes('WF-1'));

 /* §067 SECURITY EVENT MODEL — refusals are recorded as structured events */
 await call('GET','/api/license/C-ZOE',null,P);
 await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'9999'});
 const ev=(await call('GET','/api/events',null,P)).j.events.map(e=>e.type);
 t('§067 AUTH_FAILED recorded',ev.includes('AUTH_FAILED'));
 t('§067 refusal events carry no child content',!JSON.stringify((await call('GET','/api/events',null,P)).j).match(/"item"|"input"|"text"/));
 /* CK-D14 layer 2 — the ledger's own product identity, checked at boot. Kept in a suite (not only
    in the gate drill) so a mutant that removes the guard is provably killed. */
 const cp=require('child_process');
 const saved=fs.readFileSync('data/ledger.ndjson');
 const crypto=require('crypto');
 let prev='GENESIS';
 const gev={eventId:'E-FP',schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'F',source:'api',prev,
   type:'LEDGER_GENESIS',actor:'system',role:'system',subject:null,correlationId:'b',idem:'g',payload:{env:'dev',product:'HEALTHKIDZ'}};
 const hh={...gev};delete hh.hash;
 gev.hash=crypto.createHash('sha256').update(prev+JSON.stringify(hh)).digest('hex').slice(0,16);
 fs.writeFileSync('data/ledger.ndjson',JSON.stringify(gev)+'\n');
 const boot=cp.spawnSync('node',['server.js'],{stdio:'pipe',timeout:5000});
 fs.writeFileSync('data/ledger.ndjson',saved);
 t('CK-D14: a foreign-product ledger refuses startup (exit 76)',boot.status===76);
 t('CK-D14: the refusal names the foreign product honestly',/E-LEDGER-FOREIGN-PRODUCT/.test((boot.stderr||'').toString()));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nFORTRESS A: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
