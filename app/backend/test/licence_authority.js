/* S-LICAUTH — CK-D19 / D19-A licence authority. A child may PARTICIPATE in learning; a child may not SELF-ATTEST the
   authoritative completion of safety competencies. Client-supplied percentages, completion flags or server-truth event
   types never create achievement. Two layers are asserted separately: the write boundary refuses forged server-truth
   events, and the licence fold ignores any client-authored row even if one exists (e.g. restored from before the repair). */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const B='http://localhost:8787',LEDGER=path.join(__dirname,'..','data','ledger.ndjson');
const call=async(m,p,b,tok,h)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}};
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const nap=ms=>new Promise(r=>setTimeout(r,ms)); /* stay inside the real per-actor budget (>40 per 10 s is throttled): pace, never retry */
const ledger=()=>{try{return fs.readFileSync(LEDGER,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);}catch(e){return[];}};
const inject=ev=>{const L=ledger(),prev=L.length?L[L.length-1].hash:'GENESIS';const b={eventId:'E-'+crypto.randomBytes(6).toString('hex'),schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'FAM-DEMO',source:'api',prev,...ev};
  b.hash=crypto.createHash('sha256').update(prev+JSON.stringify({...b,hash:undefined})).digest('hex').slice(0,16);fs.appendFileSync(LEDGER,JSON.stringify(b)+'\n');return b.eventId;};
const KEY=(()=>{try{const m=/^SESSION_HMAC_KEY=(.*)$/m.exec(fs.readFileSync(path.join(__dirname,'..','secrets','dev.env'),'utf8'));return m?m[1].trim():null;}catch(e){return null;}})();
const resign=(tok,mut)=>{try{const p=JSON.parse(Buffer.from(tok.split('.')[0],'base64url').toString());const b=Buffer.from(JSON.stringify(mut(p))).toString('base64url');
  return b+'.'+crypto.createHmac('sha256',KEY).update(b).digest('base64url');}catch(e){return null;}};
const lic=async(id,tok)=>(await call('GET','/api/license/'+id,null,tok)).j||{};
const sk=async(id,skill,tok)=>(await lic(id,tok)).skills?.[skill];
(async()=>{
 if((await call('GET','/health')).s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const login=async(role,id,pin)=>(await call('POST','/api/auth/login',{role,id,...(pin?{pin}:{})})).j?.token||null;
 const C=await login('child','C-ALEX'),P=await login('parent','A-1','4321');
 t('precondition: child and parent sessions',!!C&&!!P);
 /* ── positive controls: learning still counts; certified completion still rises ── */
 const s0=await sk('C-ALEX','Scam radar',P);
 for(let i=0;i<12;i++)await call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'guided_practice',activityId:'PRACT-'+i},C);
 const s1=await sk('C-ALEX','Scam radar',P);
 t('PC practice counts for the child, up to the low-trust ceiling ('+s0+' → '+s1+')',s0===40&&s1===60);
 const m1=await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},C),m2=await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},C);
 const s2=await sk('C-ALEX','Scam radar',P);
 t('PC a genuinely completed, server-verified mission still raises the licence above the ceiling ('+s1+' → '+s2+')',m1.j?.correct===true&&m2.s===201&&m2.j?.serverVerified===true&&s2===64);
 await nap(10500);
 /* ── write boundary: forged server-truth events are refused, nothing is written ── */
 const p0=await sk('C-ALEX','Privacy',P),n0=ledger().length;
 const f1=await call('POST','/api/events',{type:'EVIDENCE',idem:'forge-1',payload:{skill:'Privacy',evidenceType:'independent_scenario',activityId:'FORGE-1',serverVerified:true}},C);
 t('D19-A the exploit: a child posting certified EVIDENCE through the event API is refused (403 RESERVED_EVENT_TYPE)',f1.s===403&&f1.j?.error==='RESERVED_EVENT_TYPE');
 const f2=[];for(const ty of ['evidence',' EVIDENCE ','Evidence','CYBER_MISSION_COMPLETED','MISSION_RETRY'])f2.push((await call('POST','/api/events',{type:ty,idem:'forge-'+ty,payload:{skill:'Privacy',serverVerified:true,activityId:'F-'+ty}},C)).s);
 t('D19-A spelling variants and the other learning-truth types are refused too',f2.every(s=>s===403));
 const f3=await call('POST','/api/events',{type:'EVIDENCE',subject:'C-ALEX',idem:'forge-p',payload:{skill:'Privacy',evidenceType:'mission',activityId:'FORGE-P',serverVerified:true}},P);
 t('D19-A a parent cannot attest a child\'s certified competency through the event API either',f3.s===403);
 t('D19-A nothing forged reached the ledger and the licence did not move',ledger().length===n0&&!ledger().some(e=>/^FORGE|^F-/.test(e.payload?.activityId||''))&&(await sk('C-ALEX','Privacy',P))===p0);
 /* ── the legitimate evidence endpoint cannot be bent into certification ─────── */
 t('direct 100%: a pct field is refused (400)',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'P100',payload:{pct:100}},C)).s===400);
 t('direct score: a score field is refused (400)',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'S100',score:100},C)).s===400);
 t('out-of-range and completion flags in the payload are ignored, never credited',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'OOR-1',payload:{weight:1000,pct:-5,serverVerified:true,completed:true}},C)).s===400||(await sk('C-ALEX','Privacy',P))<=60);
 t('a server-certified evidence type cannot be self-posted (403)',(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'independent_scenario',activityId:'CERT-1'},C)).s===403);
 for(let i=0;i<12;i++)await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'INC-'+i},C);
 t('incremental manipulation: 12 practice posts (worth 24) stop at the low-trust ceiling (60)',(await sk('C-ALEX','Privacy',P))===60);
 await nap(10500);
 const d0=await sk('C-ALEX','Safe clicking',P);await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'guided_practice',activityId:'DUP-1'},C);
 const d1=await sk('C-ALEX','Safe clicking',P);await call('POST','/api/evidence',{skill:'Safe clicking',evidenceType:'guided_practice',activityId:'DUP-1'},C);
 t('replay / duplicate completion: the same activity counts once',d1>d0&&(await sk('C-ALEX','Safe clicking',P))===d1);
 t('a completed mission cannot be replayed (409)',(await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},C)).s===409);
 t('omitted fields are refused (400)',(await call('POST','/api/evidence',{evidenceType:'guided_practice',activityId:'NOSKILL'},C)).s===400);
 const mia0=await lic('C-MIA',P);
 t('sibling id: a child cannot post evidence for a sibling',(await call('POST','/api/evidence',{childId:'C-MIA',skill:'Privacy',evidenceType:'guided_practice',activityId:'SIB-1'},C)).s===403&&JSON.stringify((await lic('C-MIA',P)).skills)===JSON.stringify(mia0.skills));
 t('forged / cross-family child ids are refused',(await call('POST','/api/evidence',{childId:'C-ZOE',skill:'Privacy',evidenceType:'guided_practice',activityId:'XF-1'},C)).s===403&&(await call('POST','/api/evidence',{childId:'C-NOPE',skill:'Privacy',evidenceType:'guided_practice',activityId:'XF-2'},C)).s===403);
 t('altered role / family claims on the child session are refused (401)',!!KEY&&(await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'ALT-1'},resign(C,p=>({...p,role:'parent'})))).s===401&&(await call('GET','/api/license/C-ALEX',null,resign(C,p=>({...p,familyId:'FAM-2'})))).s===401);
 /* ── fold layer: a client-authored row that does exist (restored from before the repair) is never authority ── */
 const p1=await sk('C-ALEX','Privacy',P);
 inject({type:'EVIDENCE',actor:'C-ALEX',role:'child',subject:'C-ALEX',correlationId:'R-legacy',opId:'OP-legacy',idem:'legacy-cert',payload:{skill:'Privacy',evidenceType:'independent_scenario',activityId:'LEGACY-CERT',serverVerified:true},sourceCapability:'client'});
 inject({type:'EVIDENCE',actor:'C-ALEX',role:'child',subject:'C-ALEX',correlationId:'R-legacy2',opId:'OP-legacy2',idem:'legacy-cert2',payload:{skill:'Privacy',evidenceType:'independent_scenario',activityId:'LEGACY-CERT2',serverVerified:true},sourceCapability:'server'});
 t('fold: pre-repair client-authored "certified" rows in the ledger never move the licence (even labelled source "server")',(await sk('C-ALEX','Privacy',P))===p1&&(await lic('C-ALEX',P)).derivedFrom==='ledger fold');
 const p2=await sk('C-ALEX','Privacy',P);
 inject({type:'EVIDENCE',actor:'C-ALEX',role:'child',subject:'C-ALEX',correlationId:'R-odd',idem:'odd-cert',payload:{skill:'Privacy',evidenceType:'independent_scenario',activityId:'ODD-CERT',serverVerified:true}});
 t('fold: a "serverVerified" flag on any row not minted by the server itself is never certification (stays at the low-trust ceiling)',(await sk('C-ALEX','Privacy',P))===p2&&p2===60);
 const q0=await sk('C-ALEX','Kind messaging',P);
 inject({type:'EVIDENCE',actor:'C-ALEX',role:'child',subject:'C-ALEX',correlationId:'R-legacy3',opId:'OP-legacy3',idem:'legacy-pract',payload:{skill:'Kind messaging',evidenceType:'guided_practice',activityId:'LEGACY-PRACT'},sourceCapability:'client'});
 t('fold: a client-authored row is not even practice — only the validated evidence endpoint counts ('+q0+')',(await sk('C-ALEX','Kind messaging',P))===q0&&q0===40);
 /* ── the reserved list covers every event type the server itself writes ────── */
 const src=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
 const emitted=new Set();for(const m of src.matchAll(/appendEvent\(\{type:([^,]+),/g))for(const q of m[1].matchAll(/'([A-Z_]+)'/g))emitted.add(q[1]);
 const lst=/const RESERVED_EVENT_TYPES=new Set\(\[([^\]]*)\]\)/.exec(src); const reserved=new Set(lst?[...lst[1].matchAll(/'([A-Z_]+)'/g)].map(x=>x[1]):[]);
 const missing=[...emitted].filter(x=>!reserved.has(x));
 t('every server-written event type ('+emitted.size+') is reserved from client posting'+(missing.length?' — missing: '+missing.join(','):''),emitted.size>=15&&missing.length===0);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nLICENCE AUTHORITY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('HARNESS ERROR:',e&&e.stack||e);process.exit(3);});
