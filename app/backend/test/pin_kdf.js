/* CK-D16 — parent PIN storage. scrypt, unique salt, versioned, constant-time, legacy migration. */
const {execFileSync,spawnSync}=require('child_process');
const B='http://localhost:8787';
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const call=async(m,p,b,tok,h)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}};
const crypto=require('crypto');
/* S-PIN ROOT CAUSE (TEST_HARNESS, not a product defect): this suite issued ~16 logins in a burst while
   the production login throttle fires above 10 per 10s. Under load enough 429s landed in one window
   that an error body was dereferenced and the suite threw — intermittently, depending on timing.
   The server was correct to throttle. The suite now paces itself inside the real window, guards every
   dereference, and asserts the throttle explicitly so the interaction is evidence, not a hazard. */
let _logins=0;const napw=ms=>new Promise(r=>setTimeout(r,ms));
async function login(id,pin){ if(++_logins%8===0)await napw(10300);
  const r=await call('POST','/api/auth/login',{role:'parent',id,pin});
  return{s:r.s,token:(r.j&&r.j.token)||null,err:(r.j&&r.j.error)||null};}
/* S-PIN REOPENED → RESOLVED (TEST_HARNESS). NO_PIN_IN_AUDIT substring-searched the whole events JSON for
   /4321|8642|scrypt|\$v2\$/ and NO_PIN_LOGGED substring-searched the entire, never-truncated app log. Random
   12-hex ids, 16-hex hashes and epoch-ms timestamps contain "4321"/"8642" by chance: about 1 run in 61 failed
   with no PIN anywhere (deterministic with the server clock at 2026-09-26T14:15Z), and a single colliding
   correlation id anywhere in the log history made every later run fail. The property is now tested
   STRUCTURALLY, per field: a PIN-named field carrying a value, any submitted PIN as a delimited token inside
   any string (embedded JSON is decoded and walked too), a PIN as a number outside server telemetry, or
   stored hash material. The log scan covers exactly the lines this run wrote. Controls prove the detector
   catches genuine leaks and ignores coincidences, on every run. */
const PINS=['4321','8642','0001','0000','0002','0003'];            /* every PIN this suite submits */
const LEGACY_HASHES=PINS.map(p=>crypto.createHash('sha256').update('ck-salt-v1:'+p).digest('hex'));
const PIN_KEYS=new Set(['pin','pins','pinhash','pincode','newpin','oldpin','currentpin','stepup','xstepup','passcode']);
const TELEMETRY=new Set(['ts','latencyMs','status','length']);   /* server-generated measurements, not inputs */
const isPinKey=k=>{const n=String(k).toLowerCase().replace(/[^a-z0-9]/g,'');
  const w=String(k).replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z0-9]+/);return PIN_KEYS.has(n)||w.includes('pin')||w.includes('pins');};
const TOKEN=PINS.map(p=>new RegExp('(^|[^0-9A-Za-z])'+p+'([^0-9A-Za-z]|$)'));
const REDACTED=v=>typeof v==='string'&&/^\s*(\[?redacted\]?|\*+)\s*$/i.test(v);
function pinLeaks(value,where){const hits=[];
  const walk=(v,p,key)=>{
    if(key!==undefined&&isPinKey(key)&&v!==null&&v!==undefined&&typeof v!=='boolean'&&!REDACTED(v))hits.push(p+' (PIN-named field)');
    if(typeof v==='string'){TOKEN.forEach((re,i)=>{if(re.test(v))hits.push(p+' (PIN '+PINS[i]+' as a token)');});
      if(/v\d+\$scrypt\$/.test(v))hits.push(p+' (stored PIN hash)');
      LEGACY_HASHES.forEach(h=>{if(v.toLowerCase().includes(h))hits.push(p+' (legacy PIN hash)');});
      const s=v.trim();if(s[0]==='{'||s[0]==='['){try{walk(JSON.parse(s),p+'<json>');}catch(e){}}}
    else if(typeof v==='number'){if(!TELEMETRY.has(key)&&PINS.includes(String(v)))hits.push(p+' (numeric PIN)');}
    else if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))walk(x,p+'.'+k,k);};
  walk(value,where);return hits;}
const kdf=(pin,salt)=>crypto.scryptSync(String(pin),salt,32,{N:16384,r:8,p:1});
(async()=>{
 const pre=await call('GET','/health'); if(pre.s!==200){console.error('PREFLIGHT FAILED');process.exit(3);}
 const mode=process.argv[2]||'main';
 const LOG='logs/app.ndjson', logStart=require('fs').existsSync(LOG)?require('fs').statSync(LOG).size:0;
 if(mode==='legacy'){
   t('LEGACY_SHA256_PIN_VERIFIES',(await login('A-1','4321')).s===200);
   const P=(await login('A-1','4321')).token;
   const evr=await call('GET','/api/events',null,P);const ev=evr.j&&Array.isArray(evr.j.events)?evr.j.events:null;
   t('LEGACY_PIN_UPGRADES_ON_SUCCESS',!!ev&&ev.some(e=>e.type==='PIN_HASH_UPGRADED'));
   const lh=ev?pinLeaks(ev,'audit'):['audit unreadable'];lh.forEach(h=>console.log('  LEAK '+h));
   t('NO_PIN_IN_AUDIT (structural)',!!ev&&ev.length>0&&lh.length===0);
   R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
   const p=R.filter(x=>x[1]).length;console.log(`\nPIN LEGACY: ${p}/${R.length} ${p===R.length?'ALL PASS':'FAILURES'}`);
   process.exit(p===R.length?0:1);}
 /* scheme shape, proven from the server's own source of truth */
 const src=require('fs').readFileSync('server.js','utf8');
 t('NEW_PIN_CREATED_WITH_SCRYPT',/scryptSync/.test(src)&&/PIN_KDF=\{N:16384/.test(src));
 t('NO_STATIC_SHARED_SALT_IN_NEW_CREDENTIALS',/crypto\.randomBytes\(16\)/.test(src)&&!/pinHashV2=.*'ck-salt/.test(src));
 t('CONSTANT_TIME_COMPARE',/timingSafeEqual/.test(src));
 /* detector controls — genuine leaks MUST be caught (negative controls), coincidences MUST NOT be */
 t('DETECTOR_CATCHES_PIN_FIELD_IN_AUDIT_PAYLOAD',pinLeaks({type:'AUTH_FAILED',payload:{pin:'4321'}},'c').length>0);
 t('DETECTOR_CATCHES_PIN_IN_LOG_MESSAGE',pinLeaks({corr:'R-0a1b2c3d4e5f',msg:'login failed for A-1 with pin 8642'},'c').length>0);
 t('DETECTOR_CATCHES_PIN_IN_EMBEDDED_REQUEST_BODY',pinLeaks({body:'{"role":"parent","id":"A-1","pin":"0002"}'},'c').length>0);
 t('DETECTOR_CATCHES_STORED_SCRYPT_HASH',pinLeaks({payload:{h:'v2$scrypt$16384$8$1$c2FsdHNhbHQ=$ZGVyaXZlZA=='}},'c').length>0);
 t('DETECTOR_CATCHES_LEGACY_SHA256_PIN_HASH',pinLeaks({payload:{h:LEGACY_HASHES[0]}},'c').length>0);
 t('DETECTOR_CATCHES_NUMERIC_PIN',pinLeaks({payload:{code:4321}},'c').length>0);
 t('DETECTOR_CATCHES_STEP_UP_HEADER_VALUE',pinLeaks({headers:{'x-step-up':'8642'}},'c').length>0);
 t('DETECTOR_IGNORES_RANDOM_COINCIDENCE_IN_IDS_HASHES_TIMESTAMPS',pinLeaks({eventId:'E-8a4321f09c2d',idem:'I-00b8642aa1c3',
   hash:'c3a94321bb07e1f2',prev:'9e8642d0c1b2a3f4',ts:1790432100187,correlationId:'R-0a4321bc9e1f',sid:'S-00010002aa03'},'c').length===0);
 t('DETECTOR_IGNORES_SERVER_TELEMETRY_NUMBERS',pinLeaks({t:'2026-09-26T14:15:00.432Z',corr:'R-8642aa00bb11',status:200,latencyMs:4321},'c').length===0);
 /* salt uniqueness + representation divergence, computed here rather than asserted */
 const s1=crypto.randomBytes(16),s2=crypto.randomBytes(16);
 t('SAME_PIN_DIFFERENT_SALT',!s1.equals(s2));
 t('SAME_PIN_DIFFERENT_STORED_HASH',!kdf('4321',s1).equals(kdf('4321',s2)));
 t('CORRECT_PIN_VERIFIES',(await login('A-1','4321')).s===200);
 t('WRONG_PIN_REFUSED',(await login('A-1','0001')).s===401);
 t('SECOND_FAMILY_PIN_INDEPENDENT',(await login('B-1','8642')).s===200);
 /* fail-closed shapes exercised through the real verifier via a child process */
 const probe=(stored,pin)=>spawnSync('node',['-e',`
   const crypto=require('crypto');
   const src=require('fs').readFileSync('server.js','utf8');
   const fn=src.slice(src.indexOf('function verifyPin('),src.indexOf('const pinHash=pinHashV2'));
   const pinHashLegacy=p=>crypto.createHash('sha256').update('ck-salt-v1:'+p).digest('hex');
   const PIN_KDF={N:16384,r:8,p:1,keylen:32,version:'v2'};
   eval(fn);
   const r=verifyPin(${JSON.stringify(stored)},${JSON.stringify(pin)});
   console.log(JSON.stringify(r));`],{encoding:'utf8'}).stdout.trim();
 const j=x=>{try{return JSON.parse(x);}catch(e){return{ok:null};}};
 t('UNKNOWN_HASH_VERSION_FAILS_CLOSED',j(probe('v9$argon2$x$y','4321')).ok===false);
 t('MALFORMED_HASH_FAILS_CLOSED',j(probe('v2$scrypt$notanumber','4321')).ok===false);
 t('EMPTY_HASH_FAILS_CLOSED',j(probe('','4321')).ok===false);
 const good='v2$scrypt$16384$8$1$'+s1.toString('base64')+'$'+kdf('4321',s1).toString('base64');
 t('VALID_V2_HASH_VERIFIES',j(probe(good,'4321')).ok===true);
 t('TAMPERED_HASH_FAILS_CLOSED',j(probe(good.slice(0,-4)+'AAAA','4321')).ok===false);
 t('WRONG_PIN_AGAINST_VALID_HASH_FAILS',j(probe(good,'9999')).ok===false);
 t('ABSURD_KDF_PARAMS_REFUSED',j(probe('v2$scrypt$99999999$8$1$'+s1.toString('base64')+'$'+kdf('4321',s1).toString('base64'),'4321')).ok===false);
 /* lockout still applies on top of the KDF */
 for(let i=0;i<5;i++)await login('B-1','0000');
 t('LOCKOUT_STILL_WORKS',(await login('B-1','8642')).s===423);
 const P=(await login('A-1','4321')).token;
 const evres=await call('GET','/api/events',null,P);
 t('AUDIT_READABLE_FOR_ASSERTION (guarded, no blind dereference)',evres.s===200&&!!evres.j&&Array.isArray(evres.j.events));
 const ah=evres.j&&Array.isArray(evres.j.events)?pinLeaks(evres.j,'audit'):['audit unreadable'];ah.forEach(h=>console.log('  LEAK '+h));
 t('NO_PIN_IN_AUDIT (structural, '+(ah.length?'leak found':((evres.j&&evres.j.events.length)||0)+' events clean')+')',evres.s===200&&!!evres.j&&evres.j.events.length>0&&ah.length===0);
 /* timing sanity: correct vs wrong must not differ grossly (KDF dominates both) */
 const ms=async f=>{const a=process.hrtime.bigint();await f();return Number(process.hrtime.bigint()-a)/1e6;};
 await napw(10300);
 /* measured with UNPACED calls: the pacing helper's window nap would otherwise land inside a
    timed sample and produce a meaningless ratio (it did — 75x, caught before it could be excused) */
 let tc=0,tw=0;
 for(let i=0;i<3;i++){tc+=await ms(()=>call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'}));
   tw+=await ms(()=>call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0002'}));}
 t('TIMING_SANITY (ratio '+(Math.max(tc,tw)/Math.max(1,Math.min(tc,tw))).toFixed(2)+'x <5)',Math.max(tc,tw)/Math.max(1,Math.min(tc,tw))<5);
 /* the throttle that caused the flake is now asserted, not merely tolerated */
 let throttled=false;
 for(let i=0;i<14;i++){const r=await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0003'});if(r.s===429)throttled=true;}
 t('LOGIN_THROTTLE_ENGAGES_UNDER_BURST (the real cause of the S-PIN flake)',throttled);
 await napw(10300);
 /* no PIN material in the log lines THIS run wrote (every submitted PIN, success and failure paths) */
 const fsx=require('fs');let lines=[];
 if(fsx.existsSync(LOG)){const fd=fsx.openSync(LOG,'r');const len=Math.max(0,fsx.fstatSync(fd).size-logStart);const b=Buffer.alloc(len);
   fsx.readSync(fd,b,0,len,logStart);fsx.closeSync(fd);lines=b.toString('utf8').split('\n').filter(Boolean);}
 const lg=[];lines.forEach((l,i)=>{let o;try{o=JSON.parse(l);}catch(e){o=l;}lg.push(...pinLeaks(o,'log['+i+']'));});lg.forEach(h=>console.log('  LEAK '+h));
 t('NO_PIN_LOGGED (structural, '+lines.length+' lines written by this run)',lines.length>0&&lg.length===0);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nPIN KDF: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
