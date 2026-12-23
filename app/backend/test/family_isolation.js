/* S-ISO — CK-D18 cross-family isolation. READ isolation, WRITE isolation and ATTRIBUTION isolation are
   separate properties and are asserted separately, with positive controls proving same-family access still
   works. Invariant: a principal's authentication never grants visibility into, or authority over, another
   family. Every dereference is guarded: a failure is counted, never a crash. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const B='http://localhost:8787', LEDGER=path.join(__dirname,'..','data','ledger.ndjson');
const call=async(m,p,b,tok,h)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}};
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const KEY=(()=>{try{const m=/^SESSION_HMAC_KEY=(.*)$/m.exec(fs.readFileSync(path.join(__dirname,'..','secrets','dev.env'),'utf8'));return m?m[1].trim():null;}catch(e){return null;}})();
const dec=tok=>{try{return JSON.parse(Buffer.from(String(tok).split('.')[0],'base64url').toString());}catch(e){return null;}};
/* an attacker holding a real, live session who alters the family claim — only a membership check can stop it */
const resign=(tok,mut)=>{const p=dec(tok);if(!p||!KEY)return null;const b=Buffer.from(JSON.stringify(mut({...p}))).toString('base64url');
  return b+'.'+crypto.createHmac('sha256',KEY).update(b).digest('base64url');};
const login=async(role,id,pin)=>(await call('POST','/api/auth/login',{role,id,...(pin?{pin}:{})})).j?.token||null;
const view=async(tok,q)=>{const r=await call('GET','/api/events'+(q||''),null,tok);return{s:r.s,list:Array.isArray(r.j?.events)?r.j.events:null,chain:r.j?.chain};};
const F1=new Set(['A-1','C-ALEX','C-MIA','C-SAM']), F2=new Set(['B-1','C-ZOE']);
const touches=(e,ids)=>ids.has(e.actor)||ids.has(e.subject);
const onlyFam=(list,fam,ids)=>Array.isArray(list)&&list.every(e=>e.familyId===fam&&!touches(e,ids));
const ledger=()=>{try{return fs.readFileSync(LEDGER,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);}catch(e){return[];}};
const famOf=id=>F1.has(id)?'FAM-DEMO':F2.has(id)?'FAM-2':null;
const CHILD=new Set(['C-ALEX','C-MIA','C-SAM','C-ZOE']);
(async()=>{
 if((await call('GET','/health')).s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const P1=await login('parent','A-1','4321'),P2=await login('parent','B-1','8642');
 const C1=await login('child','C-ALEX'),C2=await login('child','C-ZOE'),CS=await login('child','C-SAM');
 t('precondition: both families\' parents and children can sign in',!!(P1&&P2&&C1&&C2&&CS));
 /* mixed-family activity */
 await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'F1-ACT-1'},C1);
 await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'F2-ACT-1'},C2);
 await call('POST','/api/privacy/export',{},P1); await call('POST','/api/privacy/export',{},P2);
 await call('POST','/api/auth/login',{role:'parent',id:'B-1',pin:'0000'});            /* failed login on a FAM-2 account */
 await call('POST','/api/auth/login',{role:'parent',id:'X-9',pin:'0000'});            /* failed login on an unknown account */
 const g1=await call('POST','/api/gamestop/start',{wrapSeconds:600},C1);
 /* ── POSITIVE CONTROLS: same-family access is preserved ───────────────────── */
 const v1=await view(P1),v2=await view(P2),vc1=await view(C1);
 t('PC same-family: FAM-DEMO parent sees its child\'s evidence',v1.s===200&&!!v1.list&&v1.list.some(e=>e.type==='EVIDENCE'&&e.subject==='C-ALEX'));
 t('PC same-family: FAM-2 parent sees its child\'s evidence and its own login',v2.s===200&&!!v2.list&&v2.list.some(e=>e.type==='EVIDENCE'&&e.subject==='C-ZOE')&&v2.list.some(e=>e.type==='AUTH_LOGIN'&&e.actor==='B-1'));
 t('PC a child sees its own events',vc1.s===200&&!!vc1.list&&vc1.list.length>0&&vc1.list.every(e=>e.subject==='C-ALEX'));
 t('PC licences readable within the family',(await call('GET','/api/license/C-ALEX',null,P1)).s===200&&(await call('GET','/api/license/C-ZOE',null,P2)).s===200);
 const e1=await call('POST','/api/privacy/export',{},P1),e2=await call('POST','/api/privacy/export',{},P2);
 t('PC export is the caller\'s family',e1.j?.familyId==='FAM-DEMO'&&e2.j?.familyId==='FAM-2'&&(e2.j?.children||[]).map(c=>c.id).join()==='C-ZOE');
 t('PC a parent may write an event about its own child; a child about itself',(await call('POST','/api/events',{type:'NOTE',subject:'C-ALEX',idem:'pc-1'},P1)).s===201&&(await call('POST','/api/events',{type:'NOTE',idem:'pc-2'},C1)).s===201);
 t('PC GameStop works inside the family (child starts, own parent sees the session)',g1.s===200&&(await call('GET','/api/gamestop',null,P1)).j?.session?.childId==='C-ALEX');
 /* ── READ ISOLATION ─────────────────────────────────────────────────────────── */
 t('READ FAM-2 parent → FAM-DEMO ledger: nothing (no FAM-DEMO family, actor or subject)',v2.s===200&&onlyFam(v2.list,'FAM-2',F1));
 t('READ FAM-DEMO parent → FAM-2 ledger: nothing',v1.s===200&&onlyFam(v1.list,'FAM-DEMO',F2));
 const vc2=await view(C2);
 t('READ child → unrelated family: nothing',vc2.s===200&&!!vc2.list&&vc2.list.every(e=>e.subject==='C-ZOE'&&!touches(e,F1)));
 const fq=await view(P2,'?familyId=FAM-DEMO&subject=C-ALEX&family=FAM-DEMO&since=0');
 t('READ forged query parameters (familyId/subject/family) change nothing',fq.s===200&&onlyFam(fq.list,'FAM-2',F1));
 const h1=await view(P2,'?since=1');
 t('READ historical events (since=1) stay scoped',h1.s===200&&onlyFam(h1.list,'FAM-2',F1));
 const n0=JSON.stringify((await view(P2)).chain);for(let i=0;i<4;i++)await call('POST','/api/events',{type:'NOTE',idem:'vol-'+i},P1);
 t('READ pagination/filtering metadata does not disclose another family\'s volume',n0===JSON.stringify((await view(P2)).chain));
 t('READ direct object: FAM-2 parent → FAM-DEMO child licence is indistinguishable from an unknown id (404)',
   (await call('GET','/api/license/C-ALEX',null,P2)).s===404&&(await call('GET','/api/license/C-NOPE-404',null,P2)).s===404);
 t('READ direct object: FAM-DEMO parent → FAM-2 child licence / memory → 404',(await call('GET','/api/license/C-ZOE',null,P1)).s===404&&(await call('GET','/api/memory/C-ZOE',null,P1)).s===404);
 const en=[];for(const id of ['C-ALEX','C-MIA','C-SAM','C-QQQ','FAM-DEMO','A-1'])en.push((await call('GET','/api/license/'+id,null,P2)).s);
 t('READ enumeration of foreign and non-existent ids gives one uniform answer',en.every(s=>s===404));
 const o0=((await view(P2)).list||[]).length; await call('GET','/api/license/C-MIA',null,P2); const o1=((await view(P2)).list||[]).length;
 await call('GET','/api/license/C-NOPE-777',null,P2); const o2=((await view(P2)).list||[]).length;
 t('READ no existence oracle through the caller\'s own audit view (a foreign-existing and an unknown id leave the same trace)',o1-o0===o2-o1);
 const x2=await call('POST','/api/privacy/export',{},P2); const own2=(await view(P2)).list||[];
 const f2touch=ledger().filter(e=>touches(e,F2)&&e.type!=='CROSS_FAMILY_REFUSAL').length;   /* refusals are operator audit, in no family's view */
 t('READ export: FAM-2 export lists only FAM-2 children and counts exactly the FAM-2 parent\'s own scoped events (all of them)',
   x2.j?.familyId==='FAM-2'&&(x2.j?.children||[]).every(c=>F2.has(c.id))&&own2.length>0&&x2.j?.events===own2.length&&own2.length>=f2touch&&onlyFam(own2,'FAM-2',F1));
 const gs2=await call('GET','/api/gamestop',null,P2);
 t('READ GameStop: FAM-2 does not see FAM-DEMO\'s session or rule',gs2.s===200&&gs2.j?.session?.childId!=='C-ALEX');
 /* historical / restored pre-repair record: a correctly chained event carrying the old default-demo attribution */
 const Lh=ledger(),prev=Lh.length?Lh[Lh.length-1].hash:'GENESIS';
 const legacy={eventId:'E-legacy-f2',schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'FAM-DEMO',source:'api',prev,type:'AUTH_LOGIN',actor:'B-1',role:'parent',subject:null,correlationId:'auth',idem:'I-legacy-f2',payload:{}};
 legacy.hash=crypto.createHash('sha256').update(prev+JSON.stringify({...legacy,hash:undefined})).digest('hex').slice(0,16);
 fs.appendFileSync(LEDGER,JSON.stringify(legacy)+'\n');
 const hv1=await view(P1),hv2=await view(P2);
 t('HISTORY a pre-repair record carrying the wrong family (as restored from an old backup) reaches neither family; chain intact',
   hv1.s===200&&hv2.s===200&&!(hv1.list||[]).some(e=>e.eventId==='E-legacy-f2')&&!(hv2.list||[]).some(e=>e.eventId==='E-legacy-f2')&&hv1.chain?.ok===true);
 /* ── WRITE ISOLATION ────────────────────────────────────────────────────────── */
 const before=ledger().length;
 const w1=await call('POST','/api/events',{type:'NOTE',subject:'C-ALEX',idem:'w-1'},P2);
 t('WRITE FAM-2 parent cannot write an event about a FAM-DEMO child',w1.s!==201&&!ledger().some(e=>e.actor==='B-1'&&e.subject==='C-ALEX'&&e.type==='NOTE'));
 const w2=await call('POST','/api/events',{type:'NOTE',subject:'C-ALEX',idem:'w-2'},C2);
 t('WRITE FAM-2 child cannot write an event about a FAM-DEMO child',w2.s!==201&&!ledger().some(e=>e.actor==='C-ZOE'&&e.subject==='C-ALEX'));
 const w3=await call('POST','/api/events',{type:'NOTE',familyId:'FAM-DEMO',idem:'w-3'},P2);
 const w3e=ledger().find(e=>e.idem==='w-3'&&e.actor==='B-1');
 t('WRITE forged body familyId is ignored: the event lands in the writer\'s own family',w3.s===201&&!!w3e&&w3e.familyId==='FAM-2');
 const w4=await call('POST','/api/evidence',{childId:'C-ALEX',skill:'Privacy',evidenceType:'guided_practice',activityId:'W-4'},P2);
 t('WRITE evidence endpoint: FAM-2 parent → FAM-DEMO child refused (404), nothing written',w4.s===404&&!ledger().some(e=>e.payload?.activityId==='W-4'));
 const w5=await call('POST','/api/evidence',{childId:'C-ALEX',skill:'Privacy',evidenceType:'guided_practice',activityId:'W-5'},C2);
 t('WRITE evidence endpoint: FAM-2 child → FAM-DEMO child refused',w5.s===403&&!ledger().some(e=>e.payload?.activityId==='W-5'));
 const w6=await call('POST','/api/events',{type:'CHILD_DELETED',subject:'C-ALEX',idem:'w-6',payload:{tombstone:true}},P2);
 t('WRITE a forged CHILD_DELETED for another family\'s child is refused; the child is not tombstoned',w6.s!==201&&(await call('GET','/api/license/C-ALEX',null,P1)).j?.deleted!==true);
 const lic0=(await call('GET','/api/license/C-ALEX',null,P1)).j;
 const w7=await call('POST','/api/events',{type:'EVIDENCE',subject:'C-ALEX',idem:'w-7',payload:{skill:'Privacy',evidenceType:'mission',activityId:'W-7',serverVerified:true}},P2);
 t('WRITE forged certified EVIDENCE for another family\'s child is refused; the licence is unchanged',w7.s!==201&&JSON.stringify((await call('GET','/api/license/C-ALEX',null,P1)).j?.skills)===JSON.stringify(lic0?.skills));
 const w8=await call('POST','/api/gamestop/start',{childId:'C-ALEX',wrapSeconds:5},P2);
 t('WRITE altered target: FAM-2 parent cannot start GameStop for a FAM-DEMO child',w8.s===404);
 const g2=await call('POST','/api/gamestop/start',{wrapSeconds:600},C2);
 const fs1=(await call('GET','/api/gamestop',null,P1)).j;
 t('WRITE GameStop: a FAM-2 session never replaces FAM-DEMO\'s session',g2.s===200&&fs1?.session?.childId==='C-ALEX');
 const rq=await call('POST','/api/gamestop/request-extension',{minutes:5},C1);
 t('WRITE GameStop: FAM-2 parent cannot approve or decline a FAM-DEMO request',rq.s===201&&(await call('POST','/api/gamestop/approve',{requestId:rq.j?.request?.id},P2)).s!==200&&(await call('POST','/api/gamestop/decline',{requestId:rq.j?.request?.id},P2)).s!==200);
 const rule1=JSON.stringify((await call('GET','/api/gamestop',null,P1)).j?.rule);
 await call('POST','/api/gamestop/rule',{school:{endsAt:'18:00'}},P2,{'X-Step-Up':'8642'});
 t('WRITE rules: a FAM-2 rule change never changes FAM-DEMO\'s rule',rule1===JSON.stringify((await call('GET','/api/gamestop',null,P1)).j?.rule));
 const d6=await call('POST','/api/privacy/delete-child',{childId:'C-ALEX'},P2,{'X-Step-Up':'8642'});
 t('WRITE destructive: FAM-2 parent cannot delete a FAM-DEMO child (uniform 404)',d6.s===404&&(await call('GET','/api/license/C-ALEX',null,P1)).j?.deleted!==true);
 /* ── ATTRIBUTION ISOLATION ─────────────────────────────────────────────────── */
 const L=ledger().filter(e=>e.eventId!=='E-legacy-f2');   /* attribution is judged on what THIS server wrote; the injected legacy row is the HISTORY case */
 t('ATTR a FAM-2 adult\'s login is attributed to FAM-2',L.some(e=>e.type==='AUTH_LOGIN'&&e.actor==='B-1')&&L.filter(e=>e.type==='AUTH_LOGIN'&&e.actor==='B-1').every(e=>e.familyId==='FAM-2'));
 t('ATTR a failed login on a FAM-2 account is attributed to FAM-2',L.some(e=>e.type==='AUTH_FAILED'&&e.actor==='B-1')&&L.filter(e=>e.type==='AUTH_FAILED'&&e.actor==='B-1').every(e=>e.familyId==='FAM-2'));
 t('ATTR a failed login on an unknown account is attributed to NO family',L.filter(e=>e.actor==='X-9').length>0&&L.filter(e=>e.actor==='X-9').every(e=>e.familyId==null));
 t('ATTR FAM-2 evidence, export and GameStop events are attributed to FAM-2',['EVIDENCE','PRIVACY_EXPORT','GAMESTOP_STARTED'].every(ty=>L.some(e=>e.type===ty&&touches(e,F2))&&L.filter(e=>e.type===ty&&touches(e,F2)).every(e=>e.familyId==='FAM-2')));
 const bad=L.filter(e=>{const want=e.type==='CROSS_FAMILY_REFUSAL'?null:(CHILD.has(e.subject)?famOf(e.subject):famOf(e.actor));   /* refusals: operator audit only */return (e.familyId??null)!==want;});
 t('ATTR every event in the mixed-family ledger carries exactly its principal\'s family (system events none)'+(bad.length?' — '+bad.length+' misattributed, e.g. '+bad[0].type+'/'+bad[0].actor+'→'+bad[0].familyId:''),L.length>before&&bad.length===0);
 /* ── MEMBERSHIP / AUTHORIZATION CONTEXT ─────────────────────────────────────── */
 t('precondition: dev session key available to build altered-context attacks',!!KEY);
 const alt=resign(P2,p=>({...p,familyId:'FAM-DEMO'}));
 const va=await view(alt);
 t('CONTEXT altered family claim on a live FAM-2 session is refused (no FAM-DEMO data)',va.s===401||(va.s===200&&onlyFam(va.list,'FAM-2',F1)&&va.list.length===0));
 t('CONTEXT altered claim cannot read a FAM-DEMO licence',(await call('GET','/api/license/C-ALEX',null,alt)).s!==200);
 const om=resign(P2,p=>{delete p.familyId;return p;}), un=resign(P1,p=>({...p,familyId:'FAM-NOPE'}));
 t('CONTEXT omitted or unknown family claim is refused',(await view(om)).s===401&&(await view(un)).s===401);
 const swap=resign(C2,p=>({...p,childId:'C-ALEX',actor:'C-ALEX'}));
 t('CONTEXT a child session re-labelled as another family\'s child is refused',(await view(swap)).s===401);
 await call('POST','/api/privacy/delete-child',{childId:'C-SAM'},P1,{'X-Step-Up':'4321'});
 t('CONTEXT removed membership: a deleted child\'s still-signed session reads and writes nothing',(await view(CS)).s===401&&(await call('POST','/api/events',{type:'NOTE',idem:'rm-1'},CS)).s===401);
 await call('POST','/api/auth/logout',null,P2);
 t('CONTEXT replayed session after logout is refused',(await view(P2)).s===401);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nFAMILY ISOLATION: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('ISOLATION HARNESS ERROR:',e&&e.stack||e);process.exit(3);});
