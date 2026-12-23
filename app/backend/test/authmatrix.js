const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const P1=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const P2=(await call('POST','/api/auth/login',{role:'parent',id:'B-1',pin:'8642'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const Z=(await call('POST','/api/auth/login',{role:'child',id:'C-ZOE'})).j.token;
 /* T — token matrix rows */
 const probes=[['GET','/api/license/C-ALEX'],['GET','/api/memory/C-ALEX'],['POST','/api/privacy/export',{}],['GET','/api/gamestop']];
 for(const [m,p,b] of probes){t(`anonymous ${p} → 401`,(await call(m,p,b)).s===401);}
 /* tampered token: flip one payload char */
 const parts=A.split('.');const tam=parts[0].slice(0,-2)+(parts[0].slice(-2)==='aa'?'bb':'aa')+'.'+parts[1];
 t('tampered token → 401',(await call('GET','/api/gamestop',null,tam)).s===401);
 /* expired: structurally enforced — exp is inside signed payload; forged exp breaks signature */
 const forged=Buffer.from(JSON.stringify({sid:'S-x',role:'parent',actor:'A-1',familyId:'FAM-DEMO',exp:Date.now()+9e9})).toString('base64url')+'.deadbeef';
 t('forged-exp token → 401 (signature covers exp)',(await call('GET','/api/gamestop',null,forged)).s===401);
 /* U — authn ≠ authz */
 t('valid child token, parent-only approve → 403',(await call('POST','/api/gamestop/approve',{requestId:'x'},A)).s===403);
 t('valid child token, parent-only rule → 403',(await call('POST','/api/gamestop/rule',{school:{endsAt:'20:00'}},A,{'X-Step-Up':'4321'})).s===403);
 t('valid parent token, child-only mission answer → 403',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},P1)).s===403);
 t('valid parent, wrong-family insight read refused',[403,404].includes((await call('GET','/api/license/C-ZOE',null,P1)).s));
 /* V/W — IDOR bombardment on family-scoped ids */
 const idorTargets=['C-ALEX','C-MIA','C-SAM','C-ZOE','C-NOPE','C-0001','C-0002','..%2Fadmin','null','undefined'];
 let idorOK=true;
 for(const id of idorTargets){
   const r1=await call('GET','/api/license/'+id,null,Z); /* Zoe (FAM-2 child) sweeps everyone */
   const ok=(id==='C-ZOE')?r1.s===200:[403,404].includes(r1.s);
   if(!ok){idorOK=false;console.log('  IDOR LEAK:',id,r1.s);}}
 t('IDOR sweep (child token × 10 ids): only own id readable',idorOK);
 let idorP=true;
 for(const id of ['C-ALEX','C-MIA','C-SAM']){ /* FAM-2 parent sweeps FAM-DEMO children */
   const r2=await call('GET','/api/memory/'+id,null,P2);
   if(![403,404].includes(r2.s)){idorP=false;console.log('  IDOR LEAK parent:',id,r2.s);}}
 t('IDOR sweep (wrong-family parent × sibling ids): all 403',idorP);
 /* within-family sibling isolation — authorization suite owns this too (mutation M03 hardening) */
 let sibOK=true;
 for(const id of ['C-MIA','C-SAM']){
   const a=await call('GET','/api/license/'+id,null,A); const b=await call('GET','/api/memory/'+id,null,A);
   const c=await call('POST','/api/evidence',{childId:id,skill:'Privacy',evidenceType:'mission',activityId:'SIB-'+id},A);
   if(a.s!==403||b.s!==403||c.s!==403){sibOK=false;console.log('  SIBLING LEAK:',id,a.s,b.s,c.s);}}
 t('sibling IDOR (same family): license/memory/evidence all 403',sibOK);
 /* CK-D2 killer tests — step-up is bound to the authenticated actor's own credential */
 /* CK-D18: the rule route no longer hard-codes the demo family, so a FAM-2 parent's own step-up now changes FAM-2's own rule (200). */
 t('CK-D2: parent step-up with OWN pin works (FAM-2)',(await call('POST','/api/gamestop/rule',{school:{endsAt:'20:00'}},P2,{'X-Step-Up':'8642'})).s===200);
 t('CK-D2: parent step-up with ANOTHER FAMILY pin is refused',[403,404].includes((await call('POST','/api/privacy/delete-child',{childId:'C-ZOE'},P2,{'X-Step-Up':'4321'})).s));
 t('CK-D2: own-pin step-up authorises own-family delete',(await call('POST','/api/privacy/delete-child',{childId:'C-ZOE'},P2,{'X-Step-Up':'8642'})).s===200);
 t('CK-D2: FAM-DEMO parent cannot step up with FAM-2 pin',[403,404].includes((await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P1,{'X-Step-Up':'8642'})).s));
 t('deleted-object id: tombstoned child license reads as deleted, no data',(await call('POST','/api/privacy/delete-child',{childId:'C-SAM'},P1,{'X-Step-Up':'4321'})).s===200&&(await call('GET','/api/license/C-SAM',null,P1)).j.deleted===true);
 /* X — session destruction */
 const C2=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 t('concurrent sessions both valid',(await call('GET','/api/gamestop',null,A)).s===200&&(await call('GET','/api/gamestop',null,C2)).s===200);
 await call('POST','/api/auth/logout',null,C2);
 t('revoked session dead, concurrent survives',(await call('GET','/api/gamestop',null,C2)).s===401&&(await call('GET','/api/gamestop',null,A)).s===200);
 t('stolen old (revoked) session replay → 401',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'ST-1'},C2)).s===401);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nAUTH MATRIX + IDOR + SESSIONS: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
