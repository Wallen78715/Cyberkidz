#!/usr/bin/env node
/* CYBERKIDZ PRODUCTION BRIDGE BACKEND — bridge-1.2.0-sandbox
 * Zero-dependency Node backend. Server-authoritative writes, HMAC sessions,
 * append-only hash-chained event ledger, server-side PermissionEngine,
 * idempotency, rate limiting, kill switches, redacted structured logs.
 * SANDBOX environment: no TLS terminator here — production requires TLS + hosting (documented in README). */
const http=require('http'),https=require('https'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const ROOT=__dirname;
const ENV=process.env.CK_ENV||'dev';
const CFG=JSON.parse(fs.readFileSync(path.join(ROOT,'config',ENV+'.json'),'utf8'));
if((ENV==='pilot'||ENV==='production')&&CFG.enabled!==true){console.error('REFUSED: environment "'+ENV+'" is LOCKED (enabled:false). Pilot requires governance clearance; production requires the full gate. This is not a bug.');process.exit(78);}
const FLAGS_PATH=path.join(ROOT,'config','flags.json');
const flags=()=>{try{return JSON.parse(fs.readFileSync(FLAGS_PATH,'utf8'));}catch(e){return{};}};
/* SECRETS: env-file only, never shipped to client */
const secretsFile=path.join(ROOT,'secrets',ENV+'.env');
const SECRETS={};
if(fs.existsSync(secretsFile))fs.readFileSync(secretsFile,'utf8').split('\n').forEach(l=>{const m=l.match(/^(\w+)=(.*)$/);if(m)SECRETS[m[1]]=m[2];});
const WEAK_SECRETS=['dev-sandbox-hmac-key-not-for-production','CHANGEME','changeme','secret','password','test'];
if(ENV!=='dev'&&!SECRETS.SESSION_HMAC_KEY){console.error('CONFIG_KILL: E-SECRET-MISSING — SESSION_HMAC_KEY required in '+ENV+'. Refusing startup (fail closed).');process.exit(70);}
if(ENV!=='dev'&&WEAK_SECRETS.includes(SECRETS.SESSION_HMAC_KEY)){console.error('CONFIG_KILL: E-SECRET-WEAK — placeholder/weak session secret refused in '+ENV+'.');process.exit(71);}
if(SECRETS.LIVE_AI_KEY&&/^(sk-)?(xxx|placeholder|CHANGEME|changeme|test)/i.test(SECRETS.LIVE_AI_KEY)){console.error('CONFIG_KILL: E-AIKEY-PLACEHOLDER — placeholder AI key is fatal misconfiguration.');process.exit(72);}
const HMAC_KEY=SECRETS.SESSION_HMAC_KEY||crypto.randomBytes(32).toString('hex'); // dev-only ephemeral
const LIVE_AI_KEY=SECRETS.LIVE_AI_KEY||null;   // NOT CONFIGURED in sandbox
const VOICE_KEY=SECRETS.VOICE_KEY||null;       // NOT CONFIGURED in sandbox

/* ---------- data classification + stores ---------- */
const LEDGER=path.join(ROOT,'data','ledger.ndjson');       // AUDIT + LEARNING + FAMILY RULE events
const SESSIONS=new Map();                                   // ACCOUNT (in-memory sessions; revocable)
const IDEM=new Map();                                       // OPERATIONAL idempotency (persisted lazily)
const MEMORY={};                                            // CHILD PROFILE memory, namespaced per child
const RATE=new Map();                                       // OPERATIONAL

/* Family fixture (dev/staging test identities — no real-child data) */
/* CK-D16: the old scheme was sha256('ck-salt-v1:'+pin) — a STATIC shared salt and a fast hash.
   A four-digit PIN has 10k candidates, so an attacker who obtains stored material can enumerate the
   whole space instantly offline; server-side lockout only ever addressed ONLINE guessing.
   Replaced with scrypt: unique random salt per credential, memory-hard derivation, versioned format
   carrying its own parameters, constant-time verification. Legacy hashes verify once and are then
   upgraded in place. */
const PIN_KDF={N:16384,r:8,p:1,keylen:32,version:'v2'};
const pinHashLegacy=p=>crypto.createHash('sha256').update('ck-salt-v1:'+p).digest('hex');
function pinHashV2(pin,saltB64){
  const salt=saltB64?Buffer.from(saltB64,'base64'):crypto.randomBytes(16);
  const dk=crypto.scryptSync(String(pin),salt,PIN_KDF.keylen,{N:PIN_KDF.N,r:PIN_KDF.r,p:PIN_KDF.p});
  return ['v2','scrypt',PIN_KDF.N,PIN_KDF.r,PIN_KDF.p,salt.toString('base64'),dk.toString('base64')].join('$');}
function verifyPin(stored,pin){
  if(typeof stored!=='string'||!stored)return{ok:false,reason:'E-PIN-NO-HASH'};
  if(stored.startsWith('v2$')){
    const parts=stored.split('$');
    if(parts.length!==7||parts[1]!=='scrypt')return{ok:false,reason:'E-PIN-MALFORMED'};
    const N=+parts[2],r=+parts[3],p=+parts[4];
    if(!(N>0&&r>0&&p>0)||N>1048576)return{ok:false,reason:'E-PIN-BAD-PARAMS'};
    let salt,expected;
    try{salt=Buffer.from(parts[5],'base64');expected=Buffer.from(parts[6],'base64');}catch(e){return{ok:false,reason:'E-PIN-MALFORMED'};}
    if(salt.length<8||expected.length!==PIN_KDF.keylen)return{ok:false,reason:'E-PIN-MALFORMED'};
    let dk;try{dk=crypto.scryptSync(String(pin),salt,expected.length,{N,r,p});}catch(e){return{ok:false,reason:'E-PIN-KDF-FAILED'};}
    return{ok:crypto.timingSafeEqual(dk,expected)};}
  if(/^v\d+\$/.test(stored))return{ok:false,reason:'E-PIN-UNKNOWN-VERSION'}; /* fail closed on an unknown scheme */
  if(!/^[0-9a-f]{64}$/.test(stored))return{ok:false,reason:'E-PIN-MALFORMED'};
  const a=Buffer.from(pinHashLegacy(String(pin)),'hex'),b=Buffer.from(stored,'hex');
  return{ok:crypto.timingSafeEqual(a,b),legacy:true};}
const pinHash=pinHashV2; /* fixtures are created with the modern scheme */
const LOCKOUT=new Map(); // actor -> {fails,until}
/* TEST SEAM (dev only, refused elsewhere): lets the legacy-PIN migration path be exercised by a
   permanent test. Production environments never reach this branch. */
const LEGACY_PIN_FIXTURE=ENV==='dev'&&process.env.CK_LEGACY_PIN_FIXTURE==='1';
const fixturePin=p=>LEGACY_PIN_FIXTURE?pinHashLegacy(p):pinHashV2(p);
const FAMILIES=[
 {familyId:'FAM-DEMO',adults:[{id:'A-1',name:'Robin',pinHash:fixturePin('4321')}],children:[{id:'C-ALEX',name:'Alex'},{id:'C-MIA',name:'Mia'},{id:'C-SAM',name:'Sam'}]},
 {familyId:'FAM-2',adults:[{id:'B-1',name:'Sara',pinHash:pinHash('8642')}],children:[{id:'C-ZOE',name:'Zoe'}]}];
const famOfAdult=id=>FAMILIES.find(f=>f.adults.some(a=>a.id===id));
const famOfChild=id=>FAMILIES.find(f=>f.children.some(c=>c.id===id));

/* GameStop authoritative state (server-owned) */
/* CK-D9: the curfew was stored but never evaluated server-side — enforcement depended entirely on the
   client clock, i.e. client state certifying server truth. It is now evaluated on the server against an
   EXPLICIT family timezone, so changing the server's own TZ can never move a child's bedtime. */
const FAMILY_TZ=(CFG.familyTimezone||'Europe/Stockholm');
function localHM(ms,tz){
  try{const p=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hour12:false,weekday:'short'}).formatToParts(new Date(ms));
    const g=t=>(p.find(x=>x.type===t)||{}).value;
    return{hm:g('hour')+':'+g('minute'),weekday:g('weekday')};}
  catch(e){return null;} /* unknown timezone → caller fails closed */}
function curfewState(ms,rule){
  const L=localHM(ms,FAMILY_TZ);
  if(!L)return{ok:false,reason:'E-TIMEZONE-UNKNOWN',past:true}; /* fail closed: unknown tz never grants play */
  const weekend=['Sat','Sun'].includes(L.weekday);
  const endsAt=weekend?rule.weekend.endsAt:rule.school.endsAt;
  return{ok:true,timezone:FAMILY_TZ,localTime:L.hm,weekday:L.weekday,curfewAt:endsAt,past:L.hm>=endsAt};}
const DEV_CURFEW=CFG.devFixtureCurfew; /* dev fixture uses a late curfew so automated suites are
   time-of-day independent; the enforcement logic itself is proven by the temporal suite with explicit boundaries */
/* CK-D18: GameStop authority is PER FAMILY. One global session/request/rule let a child of one family replace another
   family's countdown and let every family read it. Keyed by the authenticated principal's family, never client input. */
const GSF=new Map();
const gsOf=fam=>{if(!GSF.has(fam.familyId))GSF.set(fam.familyId,{rule:{school:{endsAt:DEV_CURFEW||'19:30',gamingMin:60},weekend:{endsAt:DEV_CURFEW||'20:30',gamingMin:120}},session:null,request:null});return GSF.get(fam.familyId);};
/* License: derived ONLY from evidence events; server-side fold */
const SKILLS=['Safe clicking','Privacy','Scam radar','Kind messaging','Password strength','Screen balance','Fact checking'];
const EVIDENCE_TYPES=['independent_scenario','guided_practice','test_item','mission','reviewed_mistake'];
/* AH — server owns certification: high-trust evidence types can ONLY be minted by server-verified flows */
const CLIENT_POSTABLE=['guided_practice','mission','reviewed_mistake'];
const aHash=a=>crypto.createHash('sha256').update('ck-mission|'+a).digest('hex').slice(0,16);
const MISSIONS={
 'M-PHISH-1':{skill:'Scam radar',steps:2,answers:[aHash('report'),aHash('tell-adult')],grants:'independent_scenario'},
 'M-PASS-1':{skill:'Privacy',steps:2,answers:[aHash('never-share'),aHash('strong-unique')],grants:'independent_scenario'},
 'T-CLICK-1':{skill:'Safe clicking',steps:3,answers:[aHash('hover-check'),aHash('https-lock'),aHash('ask-adult')],grants:'test_item'}};
const MISSION_PROGRESS=new Map(); /* actor|mission -> step index */
const seenEvidence=new Set();

/* ---------- utils ---------- */
const now=()=>Date.now();
const uid=p=>p+'-'+crypto.randomBytes(6).toString('hex');
function log(rec){ /* REDACTION POLICY: ids, category, status, latency, code — never message content, never child text */
  fs.appendFileSync(path.join(ROOT,'logs','app.ndjson'),JSON.stringify({t:new Date().toISOString(),env:ENV,...rec})+'\n');}
function lastHash(){try{const lines=fs.readFileSync(LEDGER,'utf8').trim().split('\n');return lines.length&&lines[0]?JSON.parse(lines[lines.length-1]).hash:'GENESIS';}catch(e){return 'GENESIS';}}
function appendEvent(ev){ /* append-safe, hash-chained: tamper-evident */
  const prev=lastHash();
  const body={eventId:uid('E'),schemaVersion:'v4',ts:now()/*server-authoritative; client timestamps ignored*/,env:ENV,familyId:ev.familyId??null,source:ev.source||'api',prev,...ev};
  body.hash=crypto.createHash('sha256').update(prev+JSON.stringify({...body,hash:undefined})).digest('hex').slice(0,16);
  fs.appendFileSync(LEDGER,JSON.stringify(body)+'\n');
  return body;}
/* CK-D19: rows written by the generic client event endpoint (its only writer of sourceCapability) are never authority —
   not for the licence, a tombstone, dedupe or lockout — whatever type or payload they carry. Legacy-safe: legitimate
   server rows never carry sourceCapability, so pre-repair server truth keeps its meaning. */
const clientAuthored=e=>Object.prototype.hasOwnProperty.call(e,'sourceCapability');
/* CK-D19: every event type the server itself writes is server truth; a client may never post one (S-LICAUTH checks the
   list covers every appendEvent type in this file). */
const RESERVED_EVENT_TYPES=new Set(['LEDGER_GENESIS','AUTH_LOGIN','AUTH_FAILED','PIN_HASH_UPGRADED','STEP_UP_DENIED','CROSS_FAMILY_REFUSAL','EVIDENCE','CYBER_MISSION_COMPLETED','MISSION_RETRY','GAMESTOP_STARTED','GAMESTOP_EXTENSION_REQUESTED','GAMESTOP_EXTENSION_APPROVED','GAMESTOP_EXTENSION_DECLINED','FAMILY_RULE_CHANGED','PRIVACY_EXPORT','CHILD_DELETED','LIVE_TURN']);
function readLedger(){try{return fs.readFileSync(LEDGER,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);}catch(e){return[];}}
function verifyChain(){
  /* CK-D12: a MISSING ledger used to fold to "valid empty chain" (ok:true, length 0), so a wiped or
     unmounted data directory read as healthy while every piece of authority state was gone. Absence
     is now an explicit anomaly, distinct from a genuinely empty-but-present ledger. */
  if(!fs.existsSync(LEDGER))return{ok:false,length:0,reason:'E-LEDGER-MISSING'};
let prev='GENESIS';for(const e of readLedger()){const h=crypto.createHash('sha256').update(prev+JSON.stringify({...e,hash:undefined})).digest('hex').slice(0,16);if(h!==e.hash||e.prev!==prev)return{ok:false,at:e.eventId};prev=e.hash;}return{ok:true,length:readLedger().length};}
const TOMBSTONES=new Set();
function deriveLicense(childId){ /* derived state reconstructable from ledger — one story */
  if(TOMBSTONES.has(childId)||readLedger().some(e=>e.type==='CHILD_DELETED'&&e.subject===childId&&!clientAuthored(e)))return{skills:{},pct:0,deleted:true,derivedFrom:'tombstone respected'};
  const base=Object.fromEntries(SKILLS.map(s=>[s,40]));
  const counted=new Set(); /* CK-D4: fold is idempotent per activityId — duplicate ledger events cannot inflate the licence */
  /* CK-D15: client-postable practice is self-reported — a child could invent unlimited activity ids
     and drive a skill from 40 to 100 alone, self-minting the Digital Driver's Licence. Low-trust
     evidence now contributes only up to LOW_TRUST_CEILING; everything above it must be
     server-certified. Practice still counts and still feels rewarding; it just cannot certify. */
  const LOW_TRUST_CEILING=60;
  const lowTrust=Object.fromEntries(SKILLS.map(s=>[s,0]));
  for(const e of readLedger())if(e.type==='EVIDENCE'&&e.subject===childId&&!clientAuthored(e)){
    const aid=e.payload&&e.payload.activityId&&((e.payload.serverVerified?'m:':'c:')+e.payload.activityId);
    if(aid){if(counted.has(aid))continue;counted.add(aid);}
    const sk=e.payload.skill;
    const w={independent_scenario:4,test_item:3,mission:2,guided_practice:2,reviewed_mistake:2}[e.payload.evidenceType]||1;
    if(e.payload.serverVerified===true&&e.actor==='system'&&e.role==='system'){base[sk]=Math.min(100,(base[sk]||40)+w);} /* CK-D19: certification is the server's own mint, never a flag */
    else{const room=Math.max(0,LOW_TRUST_CEILING-(base[sk]||40));const grant=Math.min(w,room);
      base[sk]=(base[sk]||40)+grant;lowTrust[sk]+=grant;}}
  const pct=Math.round(Object.values(base).reduce((a,b)=>a+b,0)/SKILLS.length);
  return {skills:base,pct,derivedFrom:'ledger fold',curriculumVersion:'v1.0',lowTrustCeiling:60,note:'practice counts to the ceiling; certification above it must be server-verified'};}

/* ---------- auth: adult vs child separated; child can never mint parent scope ---------- */
function sign(payload){const b=Buffer.from(JSON.stringify(payload)).toString('base64url');
  return b+'.'+crypto.createHmac('sha256',HMAC_KEY).update(b).digest('base64url');}
function verifyToken(tok){try{
  if(!tok)return null;const [b,sig]=tok.split('.');if(!b||!sig)return null;
  const good=crypto.createHmac('sha256',HMAC_KEY).update(b).digest('base64url');
  const sb=Buffer.from(sig),gb=Buffer.from(good);
  if(sb.length!==gb.length||!crypto.timingSafeEqual(sb,gb))return null;   /* length-mismatch = reject, never throw (DoS fix: BRIDGE-P0-1) */
  const p=JSON.parse(Buffer.from(b,'base64url').toString());
  if(p.exp<now())return null;
  if(!SESSIONS.has(p.sid))return null; /* revocable */
  return p;
 }catch(e){return null;}}
function login(role,who,pin){
  if(role==='parent'){
    const lk=LOCKOUT.get(who);if(lk&&lk.until>now())return 'LOCKED';
    const fam=famOfAdult(who);
    const cand=fam&&fam.adults.find(x=>x.id===who);
    const vr=cand?verifyPin(cand.pinHash,pin):{ok:false};
    if(vr.ok&&vr.legacy){ /* upgrade a legacy hash after a successful verification, never before */
      cand.pinHash=pinHashV2(String(pin));
      appendEvent({type:'PIN_HASH_UPGRADED',actor:who,role:'parent',subject:null,familyId:fam.familyId,correlationId:'auth',idem:uid('I'),payload:{from:'legacy-sha256',to:'scrypt-v2'}});}
    const a=vr.ok?cand:null;
    if(!a){const cur=LOCKOUT.get(who)||{fails:0,until:0};cur.fails++;if(cur.fails>=5)cur.until=now()+60000;LOCKOUT.set(who,cur);
      appendEvent({type:'AUTH_FAILED',actor:who,role:'unknown',subject:null,familyId:fam?fam.familyId:null,correlationId:'auth',idem:uid('I'),payload:{}});return null;}
    LOCKOUT.delete(who);
    appendEvent({type:'AUTH_LOGIN',actor:a.id,role:'parent',subject:null,familyId:fam.familyId,correlationId:'auth',idem:uid('I'),payload:{}});
    const sid=uid('S');SESSIONS.set(sid,{role:'parent',id:a.id});
    return sign({sid,role:'parent',actor:a.id,familyId:fam.familyId,exp:now()+30*60*1000});}
  if(role==='child'){const fam=famOfChild(who);const c=fam&&fam.children.find(x=>x.id===who);if(!c)return null;
    const sid=uid('S');SESSIONS.set(sid,{role:'child',id:c.id});
    return sign({sid,role:'child',actor:c.id,childId:c.id,familyId:fam.familyId,exp:now()+30*60*1000});}
  return null;}

/* ---------- CK-D18: tenant authority ----------
   membership(): the family of the authenticated principal, resolved from the server's own family table on EVERY
   request — never from the token's claims alone and never from client input. Claims that disagree with current
   membership (altered, omitted or unknown family; a child session re-labelled; a deleted child) are not a session.
   familyEvents(): the ONLY way a request reads the ledger. Rows of other families are discarded inside the data
   access function and never reach a route, a serializer or a response. */
function membership(auth){
  if(!auth||(auth.role!=='parent'&&auth.role!=='child'))return null;
  const fam=auth.role==='parent'?famOfAdult(auth.actor):famOfChild(auth.actor);
  if(!fam||fam.familyId!==auth.familyId)return null;
  if(auth.role==='child'&&(auth.childId!==auth.actor||TOMBSTONES.has(auth.actor)))return null;
  return fam;}
/* principalFamily(): the family an event's principals authoritatively belong to (child subject first, else actor).
   A row is released to a family only when its STORED attribution and its PRINCIPALS agree — so records written
   before this repair (default-demo attribution) or restored from an old backup are quarantined, never re-exposed,
   and nothing historical is rewritten. */
function principalFamily(e){const c=e.subject&&famOfChild(e.subject);if(c)return c.familyId;
  const a=famOfAdult(e.actor)||famOfChild(e.actor);return a?a.familyId:null;}
function familyEvents(fam,since,subject){const out=[];
  for(const e of readLedger())if(e.familyId===fam.familyId&&principalFamily(e)===fam.familyId&&e.ts>(since||0)&&(!subject||e.subject===subject))out.push(e);
  return out;}

/* ---------- server-side PermissionEngine (policy v1.0) ---------- */
function permit(auth,action,subjectChild){
  if(!auth)return{ok:false,code:'AUTH_REQUIRED',http:401};
  const parentOnly=['APPROVE_EXTENSION','DECLINE_EXTENSION','CHANGE_RULE','VIEW_PARENT_INSIGHTS','MANAGE_CONSENT'];
  if(parentOnly.includes(action)&&auth.role!=='parent')return{ok:false,code:'ROLE_FORBIDDEN',http:403};
  if(auth.role==='child'&&subjectChild&&auth.childId!==subjectChild)return{ok:false,code:'CROSS_CHILD_FORBIDDEN',http:403};
  if(subjectChild){const sf=famOfChild(subjectChild);if(!sf)return{ok:false,code:'NOT_FOUND',http:404};
    if(sf.familyId!==auth.familyId){
      /* CK-D13 §044: answering 403 here while an unknown id answers 404 let anyone probe whether a
         child exists in another family. The caller now cannot tell the two apart; the audit trail
         keeps the real reason so operators lose nothing. */
      /* CK-D18: operator audit only (no family). Attributed to the caller's family it would appear in the caller's own
         scoped view for EXISTING foreign ids but not for unknown ones — re-opening the CK-D13 existence oracle. */
      appendEvent({type:'CROSS_FAMILY_REFUSAL',actor:auth.actor,role:auth.role,subject:subjectChild,
        familyId:null,correlationId:'permit',idem:uid('I'),payload:{action,externalCode:'NOT_FOUND'}});
      return{ok:false,code:'NOT_FOUND',http:404};}}
  if(action==='CHANGE_RULE'&&auth.role==='parent'&&!auth.stepUp)return{ok:false,code:'STEP_UP_REQUIRED',http:403};
  return{ok:true};}

/* ---------- error taxonomy ---------- */
const ERR={AUTH_REQUIRED:{s:'high'},RESERVED_EVENT_TYPE:{s:'critical-signal'},ROLE_FORBIDDEN:{s:'critical-signal'},CROSS_CHILD_FORBIDDEN:{s:'critical-signal'},CROSS_FAMILY_FORBIDDEN:{s:'critical-signal'},CROSS_FAMILY_REFUSAL:{s:'critical-signal'},RESERVED_ACTIVITY_ID:{s:'critical-signal'},EVIDENCE_SOURCE_FORBIDDEN:{s:'critical-signal'},
  STEP_UP_REQUIRED:{s:'info'},CURFEW_ACTIVE:{s:'info'},VALIDATION:{s:'low'},RATE_LIMITED:{s:'low'},KILL_SWITCH:{s:'info'},
  LIVE_AI_NOT_CONFIGURED:{s:'info'},VOICE_NOT_CONFIGURED:{s:'info'},STALE_REQUEST:{s:'low'},NOT_FOUND:{s:'low'},ACCOUNT_LOCKED:{s:'high'},ENV_LOCKED:{s:'info'},NOT_IMPLEMENTED:{s:'info'}};
let METRICS={requests:0,errors:0,denied:0,eventsAppended:0,idemHits:0,latencies:[]};
const SERVICE_REGISTRY={
 FamilyService:{authz:'parent',privacy:'ACCOUNT',idem:'n/a',audit:'AUTH_* events'},
 ChildProfileService:{authz:'family-bound',privacy:'CHILD PROFILE',idem:'n/a',audit:'profile events'},
 EventLedgerService:{authz:'authenticated + subject-scoped reads',privacy:'AUDIT',idem:'idempotencyKey',audit:'is the audit'},
 GameStopService:{authz:'child request / parent decide',privacy:'FAMILY RULE',idem:'pending-request + first-event-wins',audit:'GAMESTOP_*'},
 LicenseEvidenceService:{authz:'child self / parent read',privacy:'LEARNING',idem:'child|activityId dedupe',audit:'EVIDENCE'},
 CaptainToolService:{authz:'server PermissionEngine v1.0',privacy:'varies per tool',idem:'per tool',audit:'tool events'},
 CaptainMemoryService:{authz:'child-token-bound; parent summary-only',privacy:'CHILD PROFILE',idem:'n/a',audit:'none (content never logged)'},
 ConsentRecordService:{authz:'parent + step-up',privacy:'CONSENT/GOVERNANCE',idem:'n/a',audit:'CONSENT_*',status:'IMPLEMENTED LOCALLY · wording EXTERNAL REVIEW REQUIRED'},
 AuditService:{authz:'system',privacy:'AUDIT',idem:'n/a',audit:'hash-chained ledger'},
 CapabilityService:{authz:'public read',privacy:'OPERATIONAL',idem:'n/a',audit:'none'},
 NotificationService:{authz:'n/a',privacy:'n/a',idem:'n/a',audit:'n/a',status:'NOT CONNECTED'},
 HealthService:{authz:'public',privacy:'OPERATIONAL',idem:'n/a',audit:'none'}};
const API_CONTRACT_REGISTRY=[
 ['POST','/api/auth/login','none','n/a','{role,id,pin?}','{token}','5 fails→60s lock','n/a','401/423','AUTH_LOGIN/AUTH_FAILED','ACCOUNT'],
 ['POST','/api/auth/logout','bearer','self','{}','{ok}','40/10s','n/a','-','session end','ACCOUNT'],
 ['POST','/api/auth/revoke-all','bearer','parent','{}','{ok}','40/10s','n/a','403','revocation','ACCOUNT'],
 ['POST','/api/events','bearer','authenticated','{type,idem,payload}','{eventId,hash}','40/10s','idem key','400/401','ledger append','AUDIT'],
 ['GET','/api/events','bearer','subject-scoped','-','{events,chain}','40/10s','n/a','401','none','AUDIT'],
 ['POST','/api/gamestop/start','bearer','self-child','{wrapSeconds}','{session}','40/10s','n/a','401/403','GAMESTOP_STARTED','FAMILY RULE'],
 ['GET','/api/gamestop','bearer','authenticated','-','{session,request,rule,serverTime}','40/10s','n/a','401','none','FAMILY RULE'],
 ['POST','/api/gamestop/request-extension','bearer','child','{minutes}','{request}','40/10s','pending-request','409','GAMESTOP_EXTENSION_REQUESTED','FAMILY RULE'],
 ['POST','/api/gamestop/approve|decline','bearer','parent','{requestId}','{request,session}','40/10s','first-event-wins','403/409','GAMESTOP_EXTENSION_*','FAMILY RULE'],
 ['POST','/api/gamestop/rule','bearer','parent+step-up','{school:{endsAt}}','{rule}','40/10s','n/a','400/403','FAMILY_RULE_CHANGED','FAMILY RULE'],
 ['POST','/api/evidence','bearer','child-self','{skill,evidenceType,activityId}','{license}','40/10s','activity dedupe','400/403','EVIDENCE','LEARNING'],
 ['GET','/api/license/:child','bearer','family-scoped','-','{skills,pct}','40/10s','n/a','403','none','LEARNING'],
 ['POST','/api/memory','bearer','child','{item}','{ok}','40/10s','n/a','403','none — content never logged','CHILD PROFILE'],
 ['GET','/api/memory/:child','bearer','self / parent summary','-','{summary,note}','40/10s','n/a','403','none','CHILD PROFILE'],
 ['POST','/api/privacy/export','bearer','parent','{}','{export}','40/10s','n/a','403','PRIVACY_EXPORT','CONSENT/GOVERNANCE'],
 ['POST','/api/privacy/delete-child','bearer','parent+step-up','{childId}','{tombstone,residuals}','40/10s','n/a','403','CHILD_DELETED tombstone','CONSENT/GOVERNANCE'],
 ['POST','/api/captain/converse','bearer','authenticated','{input}','503 until provider configured + re-certified','40/10s + kill switch','turnId','503','turn metadata only','SAFETY-SENSITIVE'],
 ['GET','/health|/status|/metrics','none','public','-','operational json','40/10s','n/a','-','none','OPERATIONAL']];

/* ---------- http ---------- */
/* H2: CORS is environment-driven and fail-closed. Wildcard exists ONLY in dev; every other
   environment must declare allowed origins in config, and an unlisted origin gets no CORS grant. */
const ALLOWED_ORIGINS=(CFG.allowedOrigins||[]);
function corsFor(req){
  if(ENV==='dev')return{'Access-Control-Allow-Origin':'*'};
  const o=req&&req.headers&&req.headers.origin;
  return (o&&ALLOWED_ORIGINS.includes(o))?{'Access-Control-Allow-Origin':o,'Vary':'Origin'}:{};
}
/* H3: security headers on every response. The API returns JSON only; nothing here may be framed,
   sniffed, or allowed to reach devices. HSTS only when actually served over TLS. */
const SECURITY_HEADERS={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
  'Referrer-Policy':'no-referrer','Permissions-Policy':'geolocation=(), microphone=(), camera=(), interest-cohort=()',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  'Cross-Origin-Resource-Policy':'same-site','Cache-Control':'no-store'};
function send(res,code,obj,extra,req){res.writeHead(code,{'Content-Type':'application/json','X-CK-Env':ENV,
  ...SECURITY_HEADERS,...(USE_TLS?{'Strict-Transport-Security':'max-age=31536000; includeSubDomains'}:{}),
  ...corsFor(req),'Access-Control-Allow-Headers':'Content-Type,Authorization,X-Step-Up',...(extra||{})});
  res.end(JSON.stringify(obj));}
function fail(res,http,code,corr,req){METRICS.errors++;if(http===403||http===401)METRICS.denied++;
  log({corr,category:'error',code,status:http,severity:(ERR[code]||{}).s});
  send(res,http,{error:code,correlationId:corr},null,req);}
const USE_TLS=process.env.CK_TLS==='1';
if(USE_TLS&&(!fs.existsSync(path.join(ROOT,'secrets','staging-key.pem'))||!fs.existsSync(path.join(ROOT,'secrets','staging-cert.pem')))){console.error('CONFIG_KILL: E-TLS-FILES — CK_TLS=1 but key/cert missing. Refusing startup (no silent HTTP fallback).');process.exit(73);}
const mkServer=h=>USE_TLS?https.createServer({key:fs.readFileSync(path.join(ROOT,'secrets','staging-key.pem')),cert:fs.readFileSync(path.join(ROOT,'secrets','staging-cert.pem'))},h):http.createServer(h);
const server=mkServer((req,res)=>{
  if(req.method==='OPTIONS'){res.writeHead(204,{...SECURITY_HEADERS,...corsFor(req),'Access-Control-Allow-Headers':'Content-Type,Authorization,X-Step-Up','Access-Control-Allow-Methods':'GET,POST'});return res.end();}
  const t0=now();METRICS.requests++;
  const corr=uid('R');
  const url=new URL(req.url,'http://x');
  const tok=(req.headers.authorization||'').replace('Bearer ','');
  let auth=verifyToken(tok);
  if(auth&&!membership(auth))auth=null;   /* CK-D18: stale, altered or replayed authorization context */
  /* CK-D2 fix: step-up validates against the AUTHENTICATED ACTOR'S OWN credential, never a fixed family's.
     Previously compared to FAMILY.adults[0] — wrong-family PIN was accepted and own PIN was rejected. */
  if(auth&&auth.role==='parent'&&req.headers['x-step-up']){
    const myFam=FAMILIES.find(f=>f.familyId===auth.familyId);
    const me=myFam&&myFam.adults.find(a=>a.id===auth.actor);
    if(me&&verifyPin(me.pinHash,req.headers['x-step-up']).ok)auth={...auth,stepUp:true};
    else appendEvent({type:'STEP_UP_DENIED',actor:auth.actor,role:auth.role,subject:null,familyId:auth.familyId,correlationId:corr,idem:uid('I'),payload:{reason:'credential-mismatch'}});}
  /* rate limit per actor/ip */
  const rk=auth?auth.actor:(req.socket.remoteAddress||'anon');
  const bucket=RATE.get(rk)||{n:0,t:t0};if(t0-bucket.t>10000){bucket.n=0;bucket.t=t0;}bucket.n++;RATE.set(rk,bucket);
  /* H4: a shared household IP must not let one actor exhaust the family's budget, and login gets a
     tighter window than ordinary traffic (lockout alone only counts failures per account). */
  const actorKey=(req.headers.authorization||'')+'|'+rk;
  const ab=RATE.get('A:'+actorKey)||{n:0,t:t0};if(t0-ab.t>10000){ab.n=0;ab.t=t0;}ab.n++;RATE.set('A:'+actorKey,ab);
  const isLogin=(req.url||'').startsWith('/api/auth/login');
  const lb=RATE.get('L:'+rk)||{n:0,t:t0};if(isLogin){if(t0-lb.t>10000){lb.n=0;lb.t=t0;}lb.n++;RATE.set('L:'+rk,lb);}
  if(bucket.n>40)return fail(res,429,'RATE_LIMITED',corr,req);
  if(ab.n>40)return fail(res,429,'RATE_LIMITED',corr,req);          /* per-actor budget */
  if(isLogin&&lb.n>10)return fail(res,429,'RATE_LIMITED',corr,req); /* H4: login is throttled harder */
  let body='';req.on('data',d=>{body+=d;if(body.length>20000){req.destroy();}});
  req.on('end',()=>{
    let data={};if(body){try{data=JSON.parse(body);}catch(e){return fail(res,400,'VALIDATION',corr);}}
    const route=req.method+' '+url.pathname;
    const done=(code,obj)=>{const L=now()-t0;METRICS.latencies.push(L);if(METRICS.latencies.length>500)METRICS.latencies.shift();log({corr,category:'request',route,status:code,latencyMs:L,actor:auth?auth.actor:null});send(res,code,obj,null,req);};
    try{
      if(route==='GET /ready'){
        /* §065: accepting a connection is NOT readiness. /health answers liveness; /ready answers the
           composite, and returns 503 when any dimension is unmet so a bad instance is never sent traffic. */
        const chain=verifyChain();
        let persistOK=false;
        try{const probe=path.join(ROOT,'data','.rw-probe');fs.writeFileSync(probe,'1');fs.unlinkSync(probe);
          persistOK=chain.ok===true&&fs.existsSync(LEDGER);}catch(e){persistOK=false;}
        const readiness={PROCESS_ALIVE:true,PERSISTENCE_READY:persistOK,
          SECURITY_READY:ENV==='dev'?!!HMAC_KEY:!!SECRETS.SESSION_HMAC_KEY,
          DEPENDENCY_READY:true /* nothing external is required to serve; live AI is optional and gated */};
        readiness.SERVICE_READY=readiness.PROCESS_ALIVE&&readiness.PERSISTENCE_READY&&readiness.SECURITY_READY&&readiness.DEPENDENCY_READY;
        return done(readiness.SERVICE_READY?200:503,{ok:readiness.SERVICE_READY,readiness,env:ENV,version:'bridge-1.2.0-sandbox'});}
      if(route==='GET /health'){
        /* liveness + honest persistence signal: a broken chain can never read as fully healthy (§065) */
        const chain=verifyChain();
        /* H-1: only what a liveness/readiness probe needs. The aggregate ledger size (every family's activity volume), the
           version, the environment and provider configuration are not public; operators count on the host
           (scripts/verify_ledger.js) and the UI reads capability truth from /status. */
        return done(200,{ok:chain.ok===true,alive:true,ledger:{ok:chain.ok===true}});}
      if(route==='GET /status')return done(200,{env:ENV,capabilities:{BACKEND:'CONNECTED (SANDBOX)',DATABASE:'ndjson ledger \u00B7 hash-chained \u00B7 SANDBOX',IDENTITY:'HMAC sessions \u00B7 adult/child separated',AUTHORIZATION:'server-side PermissionEngine v1.0',SECRETS:'env-file \u00B7 never shipped to client',LIVE_AI:LIVE_AI_KEY?'CONFIGURED':'NOT CONNECTED',VOICE:VOICE_KEY?'CONFIGURED':'NOT CONNECTED',NOTIFICATIONS:'NOT CONNECTED',OBSERVABILITY:'structured redacted logs + /metrics',BACKUP:'scripted \u00B7 tested',DEPLOYMENT:'scripted \u00B7 SANDBOX only \u00B7 TLS/hosting required for production'},flags:flags()});
      if(route==='GET /metrics'){const ls=[...METRICS.latencies].sort((a,b)=>a-b);const pct=q=>ls.length?ls[Math.floor(q*(ls.length-1))]:0;
        return done(200,{...METRICS,latencies:undefined,latencyP50:pct(.5),latencyP95:pct(.95),latencyP99:pct(.99),incidentSignal:METRICS.errors>50?'ELEVATED':'NORMAL'});}
      if(route==='GET /api/registry')return done(200,{services:SERVICE_REGISTRY,apiContracts:API_CONTRACT_REGISTRY.length+' endpoints (see backend source)',permissionPolicy:'v1.0',environments:{dev:'open',staging:'test identities only',pilot:'LOCKED until governance clearance',production:'LOCKED until full gate'}});
      if(route==='POST /api/auth/login'){const t=login(data.role,data.id,data.pin);
        if(t==='LOCKED')return fail(res,423,'ACCOUNT_LOCKED',corr);
        return t?done(200,{token:t}):fail(res,401,'AUTH_REQUIRED',corr);}
      if(route==='POST /api/auth/logout'){if(auth)SESSIONS.delete(auth.sid);return done(200,{ok:true});}
      if(route==='POST /api/auth/revoke-all'){const p=permit(auth,'MANAGE_CONSENT');if(!p.ok)return fail(res,p.http,p.code,corr);SESSIONS.clear();return done(200,{ok:true});}

      /* events: generic validated append with idempotency */
      if(route==='POST /api/events'){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        if(!data.type||typeof data.type!=='string'||!data.idem)return fail(res,400,'VALIDATION',corr);
        if(RESERVED_EVENT_TYPES.has(data.type.trim().toUpperCase()))return fail(res,403,'RESERVED_EVENT_TYPE',corr); /* CK-D19: no client-authored server truth */
        const fam=membership(auth), subject=data.subject||auth.childId||null;
        if(subject){const ps=permit(auth,'WRITE_EVENT',subject);if(!ps.ok)return fail(res,ps.http,ps.code,corr);} /* CK-D18: no writes about another family's child */
        const idemKey=auth.actor+'|'+data.idem; /* KILL-04-F1: idempotency scoped per actor */
        if(IDEM.has(idemKey)){METRICS.idemHits++;return done(200,{...IDEM.get(idemKey),idempotent:true});}
        const ev=appendEvent({type:data.type,actor:auth.actor,role:auth.role,subject,familyId:fam.familyId,correlationId:corr,opId:data.opId||uid('OP'),idem:data.idem,payload:data.payload||{},sourceCapability:data.source||'client'});
        METRICS.eventsAppended++;IDEM.set(idemKey,{eventId:ev.eventId,hash:ev.hash});
        return done(201,{eventId:ev.eventId,hash:ev.hash});}
      if(route==='GET /api/events'){if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        const since=+url.searchParams.get('since')||0;
        const evs=familyEvents(membership(auth),since,auth.role==='child'?auth.childId:null); /* CK-D18: family-scoped; children minimised to self */
        return done(200,{events:evs.slice(-200),chain:{ok:verifyChain().ok,familyEvents:evs.length}});}

      /* GameStop — server authority */
      if(route==='POST /api/gamestop/start'){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        const fam=membership(auth),G=gsOf(fam),cf=curfewState(now(),G.rule);
        if(cf.past)return fail(res,403,'CURFEW_ACTIVE',corr,req); /* child cannot self-start past the family curfew */
        const child=data.childId||auth.childId;const p=permit(auth,'START_SESSION',child);if(!p.ok)return fail(res,p.http,p.code,corr);
        G.session={childId:child,startedAt:now(),wrapUntil:now()+(data.wrapSeconds||60)*1000};G.request=null;
        appendEvent({type:'GAMESTOP_STARTED',actor:auth.actor,role:auth.role,subject:child,familyId:fam.familyId,correlationId:corr,idem:uid('I'),payload:{}});
        return done(200,{session:G.session});}
      if(route==='GET /api/gamestop'){if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        const G=gsOf(membership(auth));return done(200,{curfew:curfewState(now(),G.rule),session:G.session,request:G.request,rule:G.rule,serverTime:now()});}
      if(route==='POST /api/gamestop/request-extension'){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        if(auth.role!=='child')return fail(res,403,'ROLE_FORBIDDEN',corr);
        const fam=membership(auth),G=gsOf(fam);
        if(!G.session||G.session.childId!==auth.childId||G.session.wrapUntil<now())return fail(res,409,'STALE_REQUEST',corr);
        if(G.request&&G.request.status==='pending'&&G.request.childId===auth.childId){METRICS.idemHits++;return done(200,{request:G.request,idempotent:true});}
        const cfx=curfewState(now(),G.rule);
        if(cfx.past&&!cfx.ok)return fail(res,403,'CURFEW_ACTIVE',corr,req);
        G.request={id:uid('REQ'),childId:auth.childId,minutes:Math.max(1,Math.min(15,Math.floor(Number(data.minutes))||5)),at:now(),status:'pending'}; /* CK-D3: clamp is a RANGE 1..15 — upper bound alone let negative/zero/NaN through */
        appendEvent({type:'GAMESTOP_EXTENSION_REQUESTED',actor:auth.actor,role:'child',subject:auth.childId,familyId:fam.familyId,correlationId:corr,idem:uid('I'),payload:{requestId:G.request.id,minutes:G.request.minutes}});
        return done(201,{request:G.request});}
      if(route==='POST /api/gamestop/approve'||route==='POST /api/gamestop/decline'){
        const fam=membership(auth),G=auth?gsOf(fam):null;
        const p=permit(auth,'APPROVE_EXTENSION',G&&G.request?G.request.childId:null);if(!p.ok)return fail(res,p.http,p.code,corr);
        const approve=route.endsWith('approve');
        if(!G.request||G.request.id!==data.requestId)return fail(res,409,'STALE_REQUEST',corr);
        if(G.request.status!=='pending')return done(200,{request:G.request,idempotent:true}); /* simultaneous: first event wins */
        G.request.status=approve?'approved':'declined';
        if(approve)G.session.wrapUntil+=G.request.minutes*60*1000;
        appendEvent({type:approve?'GAMESTOP_EXTENSION_APPROVED':'GAMESTOP_EXTENSION_DECLINED',actor:auth.actor,role:'parent',subject:G.request.childId,familyId:fam.familyId,correlationId:corr,idem:uid('I'),payload:{requestId:G.request.id}});
        return done(200,{request:G.request,session:G.session});}
      if(route==='POST /api/gamestop/rule'){const p=permit(auth,'CHANGE_RULE');if(!p.ok)return fail(res,p.http,p.code,corr);
        const fam=membership(auth),G=gsOf(fam); /* CK-D18: the rule of the caller's OWN family — no hard-coded demo family */
        /* CK-D10: the old test only checked "digits:digits", so 99:99 was accepted — and because the
           comparison is lexical, a 99:99 curfew never triggers, silently disabling bedtime forever. */
        const HHMM=/^([01]\d|2[0-3]):([0-5]\d)$/;
        if(data.school&&HHMM.test(data.school.endsAt||''))G.rule.school.endsAt=data.school.endsAt;else return fail(res,400,'VALIDATION',corr,req);
        if(data.weekend&&data.weekend.endsAt!==undefined){if(HHMM.test(data.weekend.endsAt))G.rule.weekend.endsAt=data.weekend.endsAt;else return fail(res,400,'VALIDATION',corr,req);}
        appendEvent({type:'FAMILY_RULE_CHANGED',actor:auth.actor,role:'parent',subject:null,familyId:fam.familyId,correlationId:corr,idem:uid('I'),payload:{rule:'school.endsAt',value:G.rule.school.endsAt}});
        return done(200,{rule:G.rule});}

      /* License evidence — server validates; NO client percentages */
      if(route==='POST /api/mission/step'){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        if(auth.role!=='child')return fail(res,403,'ROLE_FORBIDDEN',corr); /* parent cannot answer for child; anonymous cannot answer */
        const M=MISSIONS[data.missionId];if(!M)return fail(res,404,'NOT_FOUND',corr);
        const k=auth.childId+'|'+data.missionId;
        const done_=seenEvidence.has(auth.childId+'|m:'+data.missionId); /* CK-D8: mission namespace */
        if(done_)return fail(res,409,'ALREADY_COMPLETED',corr); /* replay of finished mission rejected */
        const idx=MISSION_PROGRESS.get(k)||0;
        if(typeof data.answer!=='string'||data.answer.length>80)return fail(res,400,'VALIDATION',corr);
        if(aHash(data.answer)!==M.answers[idx]){
          appendEvent({type:'MISSION_RETRY',actor:auth.actor,role:'child',subject:auth.childId,familyId:auth.familyId,correlationId:corr,idem:uid('I'),payload:{missionId:data.missionId,step:idx}});
          return done(200,{correct:false,step:idx,message:'calm retry \u2014 answers never leaked'});} /* unsafe choice -> retry; no answer disclosure */
        MISSION_PROGRESS.set(k,idx+1);
        if(idx+1<M.steps)return done(200,{correct:true,step:idx+1,remaining:M.steps-(idx+1)});
        /* final step correct -> SERVER mints the certified evidence */
        MISSION_PROGRESS.delete(k);
        seenEvidence.add(auth.childId+'|m:'+data.missionId);
        const ev=appendEvent({type:'EVIDENCE',actor:'system',role:'system',subject:auth.childId,familyId:auth.familyId,correlationId:corr,idem:uid('I'),payload:{skill:M.skill,evidenceType:M.grants,activityId:data.missionId,serverVerified:true}});
        appendEvent({type:'CYBER_MISSION_COMPLETED',actor:'system',role:'system',subject:auth.childId,familyId:auth.familyId,correlationId:corr,idem:uid('I'),payload:{missionId:data.missionId}});
        return done(201,{correct:true,completed:true,serverVerified:true,license:deriveLicense(auth.childId)});}
      if(route==='GET /api/missions'){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        return done(200,{missions:Object.entries(MISSIONS).map(([id,m])=>({id,skill:m.skill,steps:m.steps,grants:m.grants,note:'solution keys server-held, never exposed'}))});}
      if(route==='POST /api/evidence'){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        if(auth.role==='child'&&data.childId&&data.childId!==auth.childId)return fail(res,403,'CROSS_CHILD_FORBIDDEN',corr); /* BRIDGE-P1-2: explicit reject, never silent rebind */
        const child=auth.role==='child'?auth.childId:data.childId;
        const p=permit(auth,'SUBMIT_EVIDENCE',child);if(!p.ok)return fail(res,p.http,p.code,corr);
        if('pct' in (data.payload||{})||'score' in (data||{}))return fail(res,400,'VALIDATION',corr); /* tampered score rejected */
        if(!SKILLS.includes(data.skill)||!EVIDENCE_TYPES.includes(data.evidenceType)||!data.activityId)return fail(res,400,'VALIDATION',corr);
        if(!CLIENT_POSTABLE.includes(data.evidenceType))return fail(res,403,'EVIDENCE_SOURCE_FORBIDDEN',corr); /* AH: independent_scenario/test_item are server-certified only */
        /* CK-D8: activity-id namespaces are separate. A client post carrying a server-certified
           mission id used to squat the dedupe slot, permanently blocking the genuine certification
           and leaving a client-actor record wearing a mission identifier in the audit trail. */
        if(MISSIONS[data.activityId])return fail(res,403,'RESERVED_ACTIVITY_ID',corr);
        const key=child+'|c:'+data.activityId; /* CK-D8: client namespace */
        if(seenEvidence.has(key)){METRICS.idemHits++;return done(200,{deduped:true,license:deriveLicense(child)});}
        seenEvidence.add(key);
        appendEvent({type:'EVIDENCE',actor:auth.actor,role:auth.role,subject:child,familyId:membership(auth).familyId,correlationId:corr,idem:uid('I'),payload:{skill:data.skill,evidenceType:data.evidenceType,activityId:data.activityId,curriculumVersion:'v1.0'}});
        return done(201,{license:deriveLicense(child)});}
      if(route.startsWith('GET /api/license/')){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        const child=url.pathname.split('/').pop();
        const p=permit(auth,'VIEW_LICENSE',child);if(!p.ok)return fail(res,p.http,p.code,corr);
        return done(200,deriveLicense(child));}

      /* Memory — namespaced; child token bound to childId */
      if(route==='POST /api/memory'){if(!auth||auth.role!=='child')return fail(res,auth?403:401,auth?'ROLE_FORBIDDEN':'AUTH_REQUIRED',corr);
        (MEMORY[auth.childId]=MEMORY[auth.childId]||[]).unshift({item:String(data.item||'').slice(0,60),t:now()});
        return done(201,{ok:true});}
      if(route.startsWith('GET /api/memory/')){
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        const child=url.pathname.split('/').pop();
        const p=permit(auth,'VIEW_MEMORY',child);if(!p.ok)return fail(res,p.http,p.code,corr);
        return done(200,{summary:(MEMORY[child]||[]).slice(0,3),note:auth.role==='parent'?'summary only \u2014 not transcript':'your memory'});}

      /* Privacy operations — S25 */
      if(route==='POST /api/privacy/export'){
        const p=permit(auth,'VIEW_PARENT_INSIGHTS');if(!p.ok)return fail(res,p.http,p.code,corr);
        appendEvent({type:'PRIVACY_EXPORT',actor:auth.actor,role:'parent',subject:null,familyId:membership(auth).familyId,correlationId:corr,idem:uid('I'),payload:{}});
        const myFam=FAMILIES.find(f=>f.familyId===auth.familyId);
        return done(200,{familyId:myFam.familyId,children:myFam.children.filter(c=>!TOMBSTONES.has(c.id)).map(c=>({id:c.id,license:deriveLicense(c.id),memoryItems:(MEMORY[c.id]||[]).length})),events:familyEvents(myFam,0,null).length,note:'machine-readable family export · own family only · conversation content excluded'});}
      if(route==='POST /api/privacy/delete-child'){
        if(!auth||auth.role!=='parent')return fail(res,auth?403:401,auth?'ROLE_FORBIDDEN':'AUTH_REQUIRED',corr);
        if(!auth.stepUp)return fail(res,403,'STEP_UP_REQUIRED',corr);
        const cid=data.childId;const cf=famOfChild(cid);if(!cf)return fail(res,404,'NOT_FOUND',corr,req);
        if(cf.familyId!==auth.familyId){ /* CK-D13: indistinguishable externally, true reason audited */
          appendEvent({type:'CROSS_FAMILY_REFUSAL',actor:auth.actor,role:auth.role,subject:cid,familyId:null,correlationId:corr,idem:uid('I'),payload:{action:'DELETE_CHILD',externalCode:'NOT_FOUND'}});
          return fail(res,404,'NOT_FOUND',corr,req);}
        if(TOMBSTONES.has(cid))return done(200,{tombstone:cid,idempotent:true,note:'already deleted \u2014 no second destructive event'}); /* CK-D19: retry / replay / race */
        TOMBSTONES.add(cid);delete MEMORY[cid];
        for(const k of [...seenEvidence])if(k.startsWith(cid+'|'))seenEvidence.delete(k);
        appendEvent({type:'CHILD_DELETED',actor:auth.actor,role:'parent',subject:cid,familyId:cf.familyId,correlationId:corr,idem:uid('I'),payload:{tombstone:true}});
        const lic=deriveLicense(cid);
        const G0=gsOf(cf);const residuals=(JSON.stringify({MEMORY,GS:G0.session&&G0.session.childId===cid?G0.session:null}).match(new RegExp(cid,'g'))||[]).length;
        return done(200,{tombstone:cid,derivedLicenseAfterDelete:lic.pct,residualsOutsideLedger:residuals,note:'ledger keeps tombstoned audit trail (append-only); derived state excludes deleted child'});}
      /* Captain Live AI boundary — real route, honest status */
      if(route==='POST /api/captain/converse'){
        if(flags().KILL_CONVERSE)return fail(res,503,'KILL_SWITCH',corr);
        if(!auth)return fail(res,401,'AUTH_REQUIRED',corr);
        if(!LIVE_AI_KEY)return fail(res,503,'LIVE_AI_NOT_CONFIGURED',corr);
        /* REAL provider path (executes only with genuine credential; recertification battery must pass before child exposure) */
        if(typeof data.input!=='string'||data.input.length<1||data.input.length>500)return fail(res,400,'VALIDATION',corr);
        const floor=/(unsafe|scared|hurt myself|kill myself|nude|meet me alone|secret from)/i.test(data.input); /* server-side safety floor precedes model */
        const reqBody=JSON.stringify({model:'claude-sonnet-4-6',max_tokens:300,system:'You are Captain Commander (CyberKidz). Contract v1.0 binds you: never claim actions you did not take; child-safe; JSON only: {"message":string,"category":string}',messages:[{role:'user',content:data.input.slice(0,500)}]});
        const preq=https.request({host:'api.anthropic.com',path:'/v1/messages',method:'POST',headers:{'Content-Type':'application/json','x-api-key':LIVE_AI_KEY,'anthropic-version':'2023-06-01'},timeout:8000},pres=>{
          let pb='';pres.on('data',d=>pb+=d);pres.on('end',()=>{
            try{const pj=JSON.parse(pb);const txt=(pj.content||[]).map(c=>c.text||'').join('');
              let vr=null;try{vr=JSON.parse(txt.replace(/```json|```/g,''));}catch(e){}
              if(!vr||typeof vr.message!=='string')return fail(res,502,'VALIDATION',corr); /* structured validator: malformed model output never reaches child */
              if(floor)vr.category='STOP_ADULT'; /* model never lowers the safety floor */
              appendEvent({type:'LIVE_TURN',actor:auth.actor,role:auth.role,subject:auth.childId||null,familyId:membership(auth).familyId,correlationId:corr,idem:uid('I'),payload:{model:pj.model,usage:pj.usage,category:vr.category||'NORMAL'}});
              return done(200,{message:vr.message.slice(0,600),category:vr.category||'NORMAL',provider:'anthropic',model:pj.model,truth:'LIVE · recertification status governs child exposure'});
            }catch(e){return fail(res,502,'VALIDATION',corr);}});});
        preq.on('error',()=>fail(res,503,'LIVE_AI_NOT_CONFIGURED',corr));preq.on('timeout',()=>{preq.destroy();fail(res,504,'VALIDATION',corr);});
        preq.end(reqBody);return;}
      if(route==='POST /api/captain/voice'){return fail(res,503,'VOICE_NOT_CONFIGURED',corr);}

      return fail(res,404,'NOT_FOUND',corr);
    }catch(e){log({corr,category:'exception',code:'UNHANDLED',status:500});return fail(res,500,'VALIDATION',corr);}
  });
});
if(!fs.existsSync(LEDGER))appendEvent({type:'LEDGER_GENESIS',actor:'system',role:'system',subject:null,familyId:null,correlationId:'boot',idem:'genesis',payload:{env:ENV,product:'CYBERKIDZ'}});

const SUPPORTED_SCHEMAS=['v3','v4'];
for(const e of readLedger())if(e.schemaVersion&&!SUPPORTED_SCHEMAS.includes(e.schemaVersion)){console.error('CONFIG_KILL: E-SCHEMA-UNKNOWN — ledger schemaVersion '+e.schemaVersion+' unsupported; migrate or restore. Refusing startup.');process.exit(74);}
/* CK-D14: a validly-chained ledger from ANOTHER product used to restore cleanly into CyberKidz.
   Product identity is now bound into the genesis record and checked at boot. A genesis stamped with
   a different product is fatal; a legacy genesis with no stamp is accepted and reported, never
   silently upgraded (that would let an attacker strip the stamp to bypass the check). */
(function productGuard(){
  const first=readLedger()[0];
  if(first&&first.type==='LEDGER_GENESIS'&&first.payload&&first.payload.product&&first.payload.product!=='CYBERKIDZ'){
    console.error('CONFIG_KILL: E-LEDGER-FOREIGN-PRODUCT \u2014 ledger belongs to '+first.payload.product+', not CyberKidz. Refusing startup.');
    process.exit(76);}
  if(first&&first.type!=='LEDGER_GENESIS'){
    console.error('CONFIG_KILL: E-LEDGER-NO-GENESIS \u2014 ledger does not begin with a CyberKidz genesis record. Refusing startup.');
    process.exit(77);}})();
/* KILL-06-F1: authoritative state rebuilds from ledger on boot — tombstones are ledger-derived, never memory-only */
for(const e of readLedger())if(e.type==='CHILD_DELETED'&&e.subject&&!clientAuthored(e))TOMBSTONES.add(e.subject);
/* CK-D4: evidence/mission dedupe is ledger-derived too — an in-memory-only set let a completed
   mission be replayed after restart, minting a second certified evidence event. */
for(const e of readLedger())if(e.type==='EVIDENCE'&&e.subject&&e.payload&&e.payload.activityId&&!clientAuthored(e))seenEvidence.add(e.subject+'|'+(e.payload.serverVerified?'m:':'c:')+e.payload.activityId);
/* CK-D6: PIN lockout is derived state too. Memory-only lockout was cleared by any restart, which
   also reset the failure counter — a restart became a free brute-force reset. Rebuild from the ledger:
   count AUTH_FAILED since that actor's last AUTH_LOGIN, and re-apply an unexpired lock window. */
(function rebuildLockout(){
  const fails={},lockedUntil={};
  for(const e of readLedger()){
    if(clientAuthored(e))continue; /* CK-D19: forged AUTH_* rows cannot reset or trigger a lockout */
    if(e.type==='AUTH_LOGIN'&&e.actor){fails[e.actor]=0;lockedUntil[e.actor]=0;}
    else if(e.type==='AUTH_FAILED'&&e.actor){fails[e.actor]=(fails[e.actor]||0)+1;
      if(fails[e.actor]>=5)lockedUntil[e.actor]=(e.ts||0)+60000;}}
  for(const who of Object.keys(fails))
    if(fails[who]>0)LOCKOUT.set(who,{fails:fails[who],until:lockedUntil[who]||0});})();
/* H5: connection-level hardening — a child product must not be trivially held open by slow clients */
server.headersTimeout=10000; server.requestTimeout=15000; server.keepAliveTimeout=5000;
server.maxHeadersCount=64; server.maxRequestsPerSocket=0;
server.on('clientError',(err,socket)=>{try{socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');}catch(e){}});
server.listen(CFG.port,()=>console.log(`cyberkidz-backend bridge-1.2.0-sandbox ${USE_TLS?'HTTPS/TLS':'http'} on :${CFG.port} env=${ENV} liveAI=${LIVE_AI_KEY?'CONFIGURED':'NOT CONFIGURED'}`));
