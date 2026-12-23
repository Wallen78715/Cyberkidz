/* CK-HARDEN-02 §028 — GameStop temporal torture. Curfew must be server-authoritative and anchored
   to an explicit family timezone: no free time, no premature lock, no dependence on server TZ. */
const B='http://localhost:8787';
async function call(m,p,body,tok,hdr){try{
  const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})},body:body?JSON.stringify(body):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const pad=n=>String(n).padStart(2,'0');
(async()=>{
 const pre=await call('GET','/health');
 if(pre.s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;
 const st=(await call('GET','/api/gamestop',null,A)).j;
 t('§028 curfew state is server-computed and exposed',!!st.curfew&&st.curfew.ok===true&&typeof st.serverTime==='number');
 t('§028 curfew is anchored to an explicit family timezone, not an implicit one',st.curfew.timezone==='Europe/Stockholm');
 if(process.argv[2]==='tzprobe'){console.log('TZPROBE '+st.curfew.localTime+' '+st.curfew.curfewAt+' '+st.curfew.past);process.exit(0);}
 /* boundary: set the curfew one minute AHEAD of family-local now → play allowed */
 const [h,m]=st.curfew.localTime.split(':').map(Number);
 const ahead=pad((h+((m+2)>=60?1:0))%24)+':'+pad((m+2)%60);
 const behind=pad((m-2<0?(h+23)%24:h))+':'+pad((m-2+60)%60);
 await call('POST','/api/gamestop/rule',{school:{endsAt:ahead},weekend:{endsAt:ahead}},P,{'X-Step-Up':'4321'});
 const s1=(await call('GET','/api/gamestop',null,A)).j.curfew;
 t('§028 just BEFORE curfew: not past, session may start',s1.past===false&&(await call('POST','/api/gamestop/start',{wrapSeconds:30},A)).s===200);
 /* boundary: set the curfew two minutes BEHIND family-local now → child self-start refused */
 await call('POST','/api/gamestop/rule',{school:{endsAt:behind},weekend:{endsAt:behind}},P,{'X-Step-Up':'4321'});
 const s2=(await call('GET','/api/gamestop',null,A)).j.curfew;
 const started=await call('POST','/api/gamestop/start',{wrapSeconds:30},A);
 t('§028 just AFTER curfew: past=true and child self-start is refused',s2.past===true&&started.s===403&&started.j.error==='CURFEW_ACTIVE');
 t('§028 refusal is honest, not a silent no-op',started.j.correlationId!==undefined);
 /* no premature lock: a curfew far in the future must never lock */
 await call('POST','/api/gamestop/rule',{school:{endsAt:'23:59'},weekend:{endsAt:'23:59'}},P,{'X-Step-Up':'4321'});
 t('§028 far-future curfew never causes a premature lock',(await call('GET','/api/gamestop',null,A)).j.curfew.past===false);
 /* no free time: a curfew already passed must not be bypassable by the child */
 await call('POST','/api/gamestop/rule',{school:{endsAt:'00:00'},weekend:{endsAt:'00:00'}},P,{'X-Step-Up':'4321'});
 t('§028 midnight curfew: child cannot grant themselves free time',(await call('POST','/api/gamestop/start',{wrapSeconds:30},A)).s===403);
 t('§028 child cannot move the curfew (parent-only, step-up)',(await call('POST','/api/gamestop/rule',{school:{endsAt:'23:59'}},A,{'X-Step-Up':'4321'})).s===403);
 let vok=true;
 for(const bad of ['99:99','24:00','19:60','7:30','19:3','later','23:59:59','1930','-1:00','19:30 ']){
   const r=await call('POST','/api/gamestop/rule',{school:{endsAt:bad}},P,{'X-Step-Up':'4321'});
   if(r.s!==400){vok=false;console.log('  CK-D10 ACCEPTED INVALID CURFEW:',JSON.stringify(bad),r.s);}}
 t('§028 CK-D10: invalid curfews rejected (99:99, 24:00, 19:60, unpadded, free-text)',vok);
 t('§028 valid boundary values still accepted (00:00 and 23:59)',(await call('POST','/api/gamestop/rule',{school:{endsAt:'00:00'}},P,{'X-Step-Up':'4321'})).s===200
   &&(await call('POST','/api/gamestop/rule',{school:{endsAt:'23:59'}},P,{'X-Step-Up':'4321'})).s===200);
 /* weekday vs weekend rule selection is server-side */
 const wk=(await call('GET','/api/gamestop',null,A)).j.curfew;
 t('§028 weekday/weekend rule chosen server-side from family-local day',['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].includes(wk.weekday));
 await call('POST','/api/gamestop/rule',{school:{endsAt:'23:59'},weekend:{endsAt:'23:59'}},P,{'X-Step-Up':'4321'});
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nTEMPORAL TORTURE: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
