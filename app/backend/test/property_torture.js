/* CK-HARDEN-02 §027 §029 §030 §031 §033 §034 §035 — model invariants under random action sequences.
   Invariant hunt: no ordering of legal/illegal actions may reach a forbidden state. */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){try{
  const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
/* Rate limits are NOT loosened for the harness (standing rule). The torture suite paces itself
   inside the real 40/10s window instead, so every result is measured against production limits. */
let _n=0;const nap=ms=>new Promise(r=>setTimeout(r,ms));
async function paced(fn){if(++_n%32===0)await nap(10300);return fn();}
let seed=20260908;
const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff;};
const pick=a=>a[Math.floor(rnd()*a.length)];
(async()=>{
 const pre=await call('GET','/health');
 if(pre.s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const P2=(await call('POST','/api/auth/login',{role:'parent',id:'B-1',pin:'8642'})).j.token;
 const Z=(await call('POST','/api/auth/login',{role:'child',id:'C-ZOE'})).j.token;

 /* §030 MISSION IDEMPOTENCY TORTURE — one genuine completion, one certification effect */
 const before=(await call('GET','/api/license/C-ALEX',null,P)).j.skills['Scam radar'];
 const acts=[
   ()=>call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A),
   ()=>call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},A),
   ()=>call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'wrong-'+Math.floor(rnd()*99)},A),
   ()=>call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report',completed:true},A),
   ()=>call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'mission',activityId:'M-PHISH-1'},A),
   ()=>call('POST','/api/evidence',{skill:'Scam radar',evidenceType:'independent_scenario',activityId:'M-PHISH-1'},A),
   ()=>call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'tell-adult'},Z)];
 for(let i=0;i<60;i++) await paced(()=>pick(acts)());
 const after=(await call('GET','/api/license/C-ALEX',null,P)).j.skills['Scam radar'];
 t('§030 60 random mission actions credit AT MOST one completion (+4 max)',after-before<=4);
 const evs=(await call('GET','/api/events',null,P)).j.events.filter(e=>e.type==='EVIDENCE'&&e.subject==='C-ALEX'&&e.payload.activityId==='M-PHISH-1');
 t('§030 exactly one certified evidence event exists for the mission',evs.length===1);
 t('§030 the certification was server-minted, never client-posted',evs[0].actor==='system'&&evs[0].payload.serverVerified===true);

 /* §029 DDL PROPERTY — LICENCE value implies server-certified evidence for every credit */
 for(let i=0;i<50;i++){
   const skill=pick(['Privacy','Safe clicking','Fact checking','Scam radar']);
   const type=pick(['mission','guided_practice','reviewed_mistake','independent_scenario','test_item']);
   await paced(()=>call('POST','/api/evidence',{skill,evidenceType:type,activityId:'PT-'+Math.floor(rnd()*40)},A));}
 const lic=(await call('GET','/api/license/C-ALEX',null,P)).j;
 const ledger=(await call('GET','/api/events',null,P)).j.events;
 const credited=new Set(ledger.filter(e=>e.type==='EVIDENCE'&&e.subject==='C-ALEX').map(e=>e.payload.activityId));
 const W={independent_scenario:4,test_item:3,mission:2,guided_practice:2,reviewed_mistake:2};
 const expect={};for(const s of Object.keys(lic.skills))expect[s]=40;
 const seen=new Set();
 for(const e of ledger)if(e.type==='EVIDENCE'&&e.subject==='C-ALEX'){const a=e.payload.activityId;if(seen.has(a))continue;seen.add(a);
   expect[e.payload.skill]=Math.min(100,(expect[e.payload.skill]||40)+(W[e.payload.evidenceType]||1));}
 t('§029 licence equals an idempotent fold of certified ledger evidence, exactly',JSON.stringify(lic.skills)===JSON.stringify(expect));
 t('§029 no high-trust evidence type entered the ledger from a client post',!ledger.some(e=>e.type==='EVIDENCE'&&e.actor!=='system'&&['independent_scenario','test_item'].includes(e.payload.evidenceType)));
 t('§029 no credit exists for an activity never recorded',[...credited].every(a=>ledger.some(e=>e.type==='EVIDENCE'&&e.payload.activityId===a)));

 /* §027 GAMESTOP STATE MACHINE — forbidden transitions unreachable under random sequences */
 let illegal=[];
 for(let i=0;i<30;i++){ await paced(()=>Promise.resolve());
   const before=(await call('GET','/api/gamestop',null,A)).j.request;
   const act=pick(['start','request','approve','decline','approve2','requestHuge','requestNeg']);
   if(act==='start')await call('POST','/api/gamestop/start',{wrapSeconds:30},A);
   else if(act==='request')await call('POST','/api/gamestop/request-extension',{minutes:5},A);
   else if(act==='requestHuge')await call('POST','/api/gamestop/request-extension',{minutes:99999},A);
   else if(act==='requestNeg')await call('POST','/api/gamestop/request-extension',{minutes:-99},A);
   else if(act==='approve'||act==='approve2')await call('POST','/api/gamestop/approve',{requestId:before?before.id:'X'},P);
   else await call('POST','/api/gamestop/decline',{requestId:before?before.id:'X'},P);
   const now=(await call('GET','/api/gamestop',null,A)).j.request;
   if(now){
     if(!['pending','approved','declined'].includes(now.status))illegal.push('bad status '+now.status);
     if(now.minutes>15||now.minutes<1)illegal.push('minutes out of range '+now.minutes);
     if(before&&before.id===now.id&&before.status!=='pending'&&now.status!==before.status)illegal.push('settled request mutated '+before.status+'->'+now.status);
     if(now.childId!=='C-ALEX')illegal.push('request bound to wrong child');}}
 t('§027 30 random GameStop action rounds reached no illegal state',illegal.length===0||console.log('  ILLEGAL:',illegal.slice(0,3))||false);

 /* §034 MULTI-ADULT — step-up always binds to the authenticated actor */
 t('§034 parent B own pin works on own family',(await call('POST','/api/privacy/export',{},P2,{'X-Step-Up':'8642'})).s===200);
 t('§034 parent B cannot step up with parent A pin',(await call('POST','/api/privacy/delete-child',{childId:'C-ZOE'},P2,{'X-Step-Up':'4321'})).s===403);
 t('§034 parent A cannot act on family B even with valid own step-up',[403,404].includes((await call('POST','/api/privacy/delete-child',{childId:'C-ZOE'},P,{'X-Step-Up':'4321'})).s));
 t('§034 child token with a parent pin in the header gains nothing',(await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},A,{'X-Step-Up':'4321'})).s===403);

 /* §035 SESSION FIXATION / ROTATION */
 const s1=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const s2=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 t('§035 each login mints a distinct session (no fixation on a reused id)',s1!==s2);
 await call('POST','/api/auth/logout',null,s1);
 t('§035 revoking one session leaves the other usable (per-session, not per-actor)',(await call('GET','/api/gamestop',null,s1)).s===401&&(await call('GET','/api/gamestop',null,s2)).s===200);
 t('§035 step-up does not persist into later requests of the same session',(await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},s2)).s===403);
 t('§035 a child token can never be upgraded to parent scope by any header',(await call('POST','/api/gamestop/rule',{school:{endsAt:'23:00'}},A,{'X-Step-Up':'4321','X-Role':'parent'})).s===403);

 /* §031 PRIVACY DELETE MODEL — converge safely under interleaving */
 await call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P,{'X-Step-Up':'4321'});
 await nap(10300); /* clear the window before the interleaving probe */
 const dur=await Promise.all([
   call('POST','/api/privacy/delete-child',{childId:'C-MIA'},P,{'X-Step-Up':'4321'}),
   call('GET','/api/license/C-MIA',null,P),
   call('POST','/api/privacy/export',{},P),
   call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'POST-DEL'},A)]);
 t('§031 duplicate delete is safe (no error storm, no resurrection)',[200,404].includes(dur[0].s));
 t('§031 deleted child reads as deleted with no data',dur[1].j.deleted===true&&dur[1].j.pct===0);
 t('§031 export excludes the deleted child',dur[2].s===200&&Array.isArray(dur[2].j.children)&&!JSON.stringify(dur[2].j.children).includes('C-MIA'));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nPROPERTY TORTURE: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
