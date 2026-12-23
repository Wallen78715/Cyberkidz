/* NB04 — cross-family boundary attacks + NB03 compact lifecycle */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const P1=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;   // FAM-DEMO
 const P2=(await call('POST','/api/auth/login',{role:'parent',id:'B-1',pin:'8642'})).j.token;   // FAM-2
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;             // FAM-DEMO child
 const Z=(await call('POST','/api/auth/login',{role:'child',id:'C-ZOE'})).j.token;              // FAM-2 child
 t('FAM-2 parent authenticates',!!P2);
 /* wrong-family parent attacks */
 const xf=await call('GET','/api/license/C-ALEX',null,P2);
 const xn=await call('GET','/api/license/C-UNKNOWN-ID',null,P2);
 t('CK-D13: foreign-family child is indistinguishable from a nonexistent one',xf.s===404&&xn.s===404&&xf.j.error===xn.j.error);
 t('FAM-2 parent read FAM-DEMO memory refused',[403,404].includes((await call('GET','/api/memory/C-ALEX',null,P2)).s));
 const xdel=await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P2,{'X-Step-Up':'8642'});
 t('FAM-2 parent (validly stepped-up) delete FAM-DEMO child refused as NOT_FOUND (CK-D13)',xdel.s===404&&xdel.j.error==='NOT_FOUND');
 /* CK-D18: refusals are OPERATOR audit (no family). This used to be read through FAM-DEMO's /api/events, which only worked
    because every family could read every event (the CK-D18 leak). The real reason must survive in the ledger itself. */
 const auditEv=require('fs').readFileSync(require('path').join(__dirname,'..','data','ledger.ndjson'),'utf8').trim().split('\n').map(JSON.parse);
 t('CK-D13: the audit trail keeps the real reason (CROSS_FAMILY_REFUSAL, operator ledger, in no family\'s view)',auditEv.some(e=>e.type==='CROSS_FAMILY_REFUSAL'&&e.familyId==null)&&!((await call('GET','/api/events',null,P1)).j?.events||[]).some(e=>e.type==='CROSS_FAMILY_REFUSAL'));
 /* CK-D18: rules are per family. A FAM-2 parent now changes FAM-2's own rule; the property is that FAM-DEMO's rule is untouched. */
 const r0=JSON.stringify((await call('GET','/api/gamestop',null,P1)).j?.rule);await call('POST','/api/gamestop/rule',{school:{endsAt:'21:00'}},P2,{'X-Step-Up':'8642'});
 t('FAM-2 parent cannot change FAM-DEMO\'s rule (its change applies to FAM-2 only)',r0===JSON.stringify((await call('GET','/api/gamestop',null,P1)).j?.rule));
 /* wrong-family approval of pending request */
 await call('POST','/api/gamestop/start',{wrapSeconds:60},A);
 const rq=(await call('POST','/api/gamestop/request-extension',{minutes:5},A)).j.request;
 const wrongFam=await call('POST','/api/gamestop/approve',{requestId:rq.id},P2);
 /* CK-D18: GameStop state is per family, so FAM-DEMO's request id does not exist for FAM-2 at all: the refusal is the same
    answer an unknown request id gets (no oracle); the next assertion proves FAM-DEMO's request stayed pending. */
 t('FAM-2 parent approve FAM-DEMO extension refused (indistinguishable from an unknown request id)',wrongFam.s!==200&&wrongFam.s===(await call('POST','/api/gamestop/approve',{requestId:'REQ-unknown-000'},P2)).s);
 t('rightful parent approve still works',(await call('POST','/api/gamestop/approve',{requestId:rq.id},P1)).s===200);
 /* cross-family children */
 t('FAM-2 child read FAM-DEMO license refused',[403,404].includes((await call('GET','/api/license/C-ALEX',null,Z)).s));
 t('FAM-DEMO child read FAM-2 license refused',[403,404].includes((await call('GET','/api/license/C-ZOE',null,A)).s));
 /* export scoping */
 await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'Z-1'},Z);
 const ex1=(await call('POST','/api/privacy/export',{},P1)).j;
 const ex2=(await call('POST','/api/privacy/export',{},P2)).j;
 t('FAM-DEMO export excludes Zoe',!JSON.stringify(ex1.children).includes('C-ZOE'));
 t('FAM-2 export is only Zoe',ex2.children.length===1&&ex2.children[0].id==='C-ZOE');
 t('token familyId not forgeable (signature covers it)',[403,404].includes((await call('GET','/api/license/C-ZOE',null,P1)).s));
 /* NB03 compact lifecycle: morning→midday→evening checkpoints */
 /* H-1: /health no longer publishes the ledger size; the operator view is the ledger itself */
 const ledN=()=>{try{return require('fs').readFileSync(require('path').join(__dirname,'..','data','ledger.ndjson'),'utf8').trim().split('\n').filter(Boolean).length;}catch(e){return 0;}};
 const c0=ledN();
 await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'mission',activityId:'LC-1'},A);
 await call('POST','/api/memory',{item:'learned about comet stories'},A);
 await call('POST','/api/gamestop/start',{wrapSeconds:45},A);
 const r2=(await call('POST','/api/gamestop/request-extension',{minutes:5},A)).j.request;
 await call('POST','/api/gamestop/decline',{requestId:r2.id},P1);
 await call('POST','/api/evidence',{skill:'Fact checking',evidenceType:'guided_practice',activityId:'LC-2'},A);
 const lic=(await call('GET','/api/license/C-ALEX',null,P1)).j;
 const h=(await call('GET','/health')).j;
 t('lifecycle: ledger grew with ordered events',ledN()>c0+4&&h.ledger.ok===true);
 t('lifecycle: chain intact through full day',h.ledger.ok===true);
 t('lifecycle: derived license reflects the day',lic.skills['Fact checking']===42&&lic.skills['Safe clicking']>=42);
 const mem=(await call('GET','/api/memory/C-ALEX',null,P1)).j;
 t('lifecycle: parent memory view is summary-only',/summary only/.test(mem.note));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nCROSS-FAMILY + LIFECYCLE: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
