/* S-STEPUP — CK-D19 / D19-B. Ordinary authentication is NOT step-up authorization for a destructive child-account
   action. The step-up proof in this product is the acting parent's own PIN, presented WITH the destructive request and
   verified against that parent's own credential; its lifetime is that one request. Two layers are asserted separately:
   no path writes a deletion without step-up, and the tombstone fold ignores any client-authored deletion row. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const B='http://localhost:8787',LEDGER=path.join(__dirname,'..','data','ledger.ndjson');
const call=async(m,p,b,tok,h)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}};
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const ledger=()=>{try{return fs.readFileSync(LEDGER,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);}catch(e){return[];}};
const inject=ev=>{const L=ledger(),prev=L.length?L[L.length-1].hash:'GENESIS';const b={eventId:'E-'+crypto.randomBytes(6).toString('hex'),schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'FAM-DEMO',source:'api',prev,...ev};
  b.hash=crypto.createHash('sha256').update(prev+JSON.stringify({...b,hash:undefined})).digest('hex').slice(0,16);fs.appendFileSync(LEDGER,JSON.stringify(b)+'\n');};
const deletions=id=>ledger().filter(e=>e.type==='CHILD_DELETED'&&e.subject===id).length;
const alive=async(id,tok)=>(await call('GET','/api/license/'+id,null,tok)).j?.deleted!==true;
const DEL=(id,tok,pin)=>call('POST','/api/privacy/delete-child',{childId:id},tok,pin!==undefined?{'X-Step-Up':pin}:undefined);
(async()=>{
 if((await call('GET','/health')).s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const login=async(role,id,pin)=>(await call('POST','/api/auth/login',{role,id,...(pin?{pin}:{})})).j?.token||null;
 const P1=await login('parent','A-1','4321'),P2=await login('parent','B-1','8642'),C1=await login('child','C-ALEX'),CM=await login('child','C-MIA'),CS=await login('child','C-SAM');
 t('precondition: sessions for both parents and three children',!!(P1&&P2&&C1&&CM&&CS));
 /* ── the exploit and its variants: no deletion without step-up through any path ── */
 const x1=await call('POST','/api/events',{type:'CHILD_DELETED',subject:'C-MIA',idem:'del-x1',payload:{tombstone:true}},P1);
 t('D19-B the exploit: CHILD_DELETED through the event API is refused (403 RESERVED_EVENT_TYPE)',x1.s===403&&x1.j?.error==='RESERVED_EVENT_TYPE');
 const xs=[];for(const ty of ['child_deleted','CHILD_DELETED ','Child_Deleted'])xs.push((await call('POST','/api/events',{type:ty,subject:'C-MIA',idem:'del-'+ty},P1)).s);
 t('D19-B spelling variants are refused too',xs.every(s=>s===403));
 t('D19-B nothing was written; the child is alive and its session still works',deletions('C-MIA')===0&&await alive('C-MIA',P1)&&(await call('GET','/api/events',null,CM)).s===200);
 /* ── the real route: step-up present, valid, own, scoped, fresh ─────────────── */
 const m1=await DEL('C-MIA',P1);
 t('missing step-up → 403 STEP_UP_REQUIRED, not deleted',m1.s===403&&m1.j?.error==='STEP_UP_REQUIRED'&&await alive('C-MIA',P1));
 const n0=ledger().filter(e=>e.type==='STEP_UP_DENIED').length, m2=await DEL('C-MIA',P1,'0000');
 t('invalid proof (wrong PIN) → 403, not deleted, the denial is audited',m2.s===403&&await alive('C-MIA',P1)&&ledger().filter(e=>e.type==='STEP_UP_DENIED').length===n0+1);
 t('another principal\'s proof (the other family\'s parent PIN) is refused',(await DEL('C-MIA',P1,'8642')).s===403&&await alive('C-MIA',P1));
 t('a valid own proof cannot reach another family\'s child (uniform 404)',(await DEL('C-MIA',P2,'8642')).s===404&&await alive('C-MIA',P1));
 t('proof for another action does not carry over: step-up on a rule change, then a delete without proof → 403',
   (await call('POST','/api/gamestop/rule',{school:{endsAt:'23:59'}},P1,{'X-Step-Up':'4321'})).s===200&&(await DEL('C-MIA',P1)).s===403&&await alive('C-MIA',P1));
 t('a child cannot delete — not even with a PIN header',(await DEL('C-MIA',C1,'4321')).s===403&&await alive('C-MIA',P1));
 const P1b=await login('parent','A-1','4321'); await call('POST','/api/auth/logout',null,P1b);
 t('stale (logged-out) session with a valid proof → 401',(await DEL('C-MIA',P1b,'4321')).s===401&&await alive('C-MIA',P1));
 /* ── fold layer: a client-authored deletion row that does exist is never authority ── */
 inject({type:'CHILD_DELETED',actor:'A-1',role:'parent',subject:'C-MIA',correlationId:'R-legacy',opId:'OP-legacy',idem:'legacy-del',payload:{tombstone:true},sourceCapability:'client'});
 t('fold: a pre-repair client-authored CHILD_DELETED row in the ledger does not tombstone the child',await alive('C-MIA',P1)&&(await call('GET','/api/events',null,CM)).s===200);
 /* ── positive control: the legitimate destructive action still works ─────────── */
 const ok=await DEL('C-SAM',P1,'4321');
 t('PC a parent with a valid, own, fresh step-up deletes its own child: tombstoned, sessions end, memory gone',
   ok.s===200&&ok.j?.tombstone==='C-SAM'&&!(await alive('C-SAM',P1))&&(await call('GET','/api/events',null,CS)).s===401&&deletions('C-SAM')===1);
 /* ── retry, replay and race ─────────────────────────────────────────────────── */
 const again=await DEL('C-SAM',P1,'4321');
 t('retry / replay of the same deletion is idempotent: 200, no second destructive event',again.s===200&&again.j?.idempotent===true&&deletions('C-SAM')===1);
 const race=await Promise.all([DEL('C-MIA',P1,'4321'),DEL('C-MIA',P1,'4321'),DEL('C-MIA',P1,'4321')]);
 t('race: three concurrent valid deletions → every answer 200, exactly one CHILD_DELETED row',race.every(r=>r.s===200)&&deletions('C-MIA')-ledger().filter(e=>e.type==='CHILD_DELETED'&&e.subject==='C-MIA'&&e.sourceCapability).length===1);
 R.forEach(([n,ok2])=>console.log((ok2?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nSTEP-UP DESTRUCTIVE: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('HARNESS ERROR:',e&&e.stack||e);process.exit(3);});
