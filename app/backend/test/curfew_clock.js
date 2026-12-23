/* S-CLOCK — explicit controlled-time curfew boundaries (S-INT repair). Each case boots a fresh server whose
   clock is set to an exact family-local instant through the test-only preload test/support/fixed_clock.js;
   the production curfew code runs unchanged. First assertion per case proves the controlled clock is in
   effect (the server itself reports the intended weekday and local time); the second pins the product's
   bedtime semantics at that instant. Europe/Stockholm: 21–27 Sep 2026 is CEST (UTC+2), 26 Oct 2026 CET (UTC+1). */
'use strict';
const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const B='http://localhost:8787', PRELOAD=path.join(__dirname,'support','fixed_clock.js');
const call=async(m,p,b,tok,h)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}};
const nap=ms=>new Promise(r=>setTimeout(r,ms));
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const CASES=[ // [label, UTC instant, rule (null = dev fixture 23:59/23:59), child self-start allowed?, expected 'Www HH:MM']
 ['weekday 19:59 — before a 20:00 school curfew','2026-09-21T17:59:00Z',{school:'20:00'},true,'Mon 19:59'],
 ['weekday 20:00 — the curfew minute itself is inside the curfew','2026-09-21T18:00:00Z',{school:'20:00'},false,'Mon 20:00'],
 ['weekday 20:01 — after the curfew','2026-09-21T18:01:00Z',{school:'20:00'},false,'Mon 20:01'],
 ['weekend 20:01 — the school curfew does not apply on Saturday','2026-09-26T18:01:00Z',{school:'20:00'},true,'Sat 20:01'],
 ['weekend 20:29 — before a 20:30 weekend curfew','2026-09-26T18:29:00Z',{school:'20:00',weekend:'20:30'},true,'Sat 20:29'],
 ['weekend 20:30 — at the weekend curfew','2026-09-26T18:30:00Z',{school:'20:00',weekend:'20:30'},false,'Sat 20:30'],
 ['Friday 23:59 — the last minute of a school day is inside a 23:59 curfew','2026-09-25T21:59:00Z',null,false,'Fri 23:59'],
 ['midnight Friday→Saturday 00:00 — a new day under the weekend rule','2026-09-25T22:00:00Z',{school:'20:00',weekend:'20:30'},true,'Sat 00:00'],
 ['Sunday 23:59 — inside the 23:59 weekend curfew','2026-09-27T21:59:00Z',null,false,'Sun 23:59'],
 ['midnight Sunday→Monday 00:00 — the school rule applies again','2026-09-27T22:00:00Z',{school:'20:00'},true,'Mon 00:00'],
 ['a 00:00 curfew means no self-start at any time that day (Tue 12:00)','2026-09-22T10:00:00Z',{school:'00:00'},false,'Tue 12:00'],
 ['DST, CET: Monday 2026-10-26 19:59 local','2026-10-26T18:59:00Z',{school:'20:00'},true,'Mon 19:59'],
 ['DST, CET: Monday 2026-10-26 20:00 local','2026-10-26T19:00:00Z',{school:'20:00'},false,'Mon 20:00']];
(async()=>{
 if((await call('GET','/health')).s!==0){console.error('PREFLIGHT FAILED: port 8787 is already served — this suite must own its servers');process.exit(3);}
 for(const [label,instant,rule,allowed,local] of CASES){
  fs.rmSync(path.join(__dirname,'..','data','ledger.ndjson'),{force:true});
  const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),stdio:'ignore',
    env:{...process.env,CK_ENV:'dev',NODE_OPTIONS:'--require '+PRELOAD,CK_CLOCK_TARGET:String(Date.parse(instant)),CK_CLOCK_ANCHOR:String(Date.now())}});
  const gone=new Promise(r=>srv.on('exit',r));
  let up=false;for(let i=0;i<100&&!up;i++){await nap(100);up=(await call('GET','/health')).s===200;}
  let cf=null,st={s:0,j:null};
  if(up){ const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j?.token;
    if(rule)await call('POST','/api/gamestop/rule',{school:{endsAt:rule.school},...(rule.weekend?{weekend:{endsAt:rule.weekend}}:{})},P,{'X-Step-Up':'4321'});
    const C=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j?.token;
    cf=(await call('GET','/api/gamestop',null,C)).j?.curfew||null;
    st=await call('POST','/api/gamestop/start',{wrapSeconds:30},C); }
  const seen=cf?cf.weekday+' '+cf.localTime:'no curfew state';
  t(label+' — the server runs at the controlled instant ('+seen+')',seen===local);
  t(label+' — child self-start '+(allowed?'allowed (200)':'refused (403 CURFEW_ACTIVE)'),allowed?st.s===200:(st.s===403&&st.j?.error==='CURFEW_ACTIVE'));
  srv.kill('SIGTERM'); await gone; }
 /* FOUNDER-APPROVED CK-D18 semantics: an unauthenticated start is refused as unauthenticated (401) BEFORE any family
    bedtime is evaluated — even at an instant when every family's curfew is active (Friday 23:59 under the 23:59 fixture). */
 {fs.rmSync(path.join(__dirname,'..','data','ledger.ndjson'),{force:true});
  const srv=spawn('node',['server.js'],{cwd:path.join(__dirname,'..'),stdio:'ignore',env:{...process.env,CK_ENV:'dev',NODE_OPTIONS:'--require '+PRELOAD,CK_CLOCK_TARGET:String(Date.parse('2026-09-25T21:59:30Z')),CK_CLOCK_ANCHOR:String(Date.now())}});
  const gone=new Promise(r=>srv.on('exit',r));let up=false;for(let i=0;i<100&&!up;i++){await nap(100);up=(await call('GET','/health')).s===200;}
  const u=await call('POST','/api/gamestop/start',{wrapSeconds:30});
  t('founder-approved order: unauthenticated GameStop start → 401 before bedtime evaluation (Fri 23:59, curfew active)',up&&u.s===401&&u.j?.error==='AUTH_REQUIRED');
  srv.kill('SIGTERM');await gone;}
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nCURFEW CLOCK: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
