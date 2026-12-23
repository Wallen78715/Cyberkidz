#!/usr/bin/env node
/* CK writer ownership — one writer per repository, provably. Repair of F4 + F8 + W-2 (INC-2026-09-21).
   Ownership is a GENERATION held by a secret TOKEN — not a name, not a PID, not a conversation.
   · acquire creates gen-<N+1>.json by exclusive create (atomic). The token is printed once; only its
     sha256 is stored. A label is a claim; the token is the proof.
   · only the holder of the CURRENT generation's token may refresh or release. A foreign release —
     live or stale — is refused and journaled (W-2).
   · a stale lease is never deleted. Recovery is an explicit TAKEOVER that must name the generation it
     displaces and give a reason; it creates generation N+1 and journals who, whom, gap and worktree
     state. A displaced owner learns it on its next action (E-LEASE-LOST) — a pause cannot hide it (F8).
   · an owner coming back after a pause resumes explicitly (refresh); the resume and the gap are journaled.
   · install-guard adds a reference-transaction hook: every ref update in this repository is refused
     unless it is made by the current, FRESH lease owner. Refusals and moves are journaled.
   · state lives in <git-common-dir>/ck-writer of the repository in the CURRENT DIRECTORY, so a test run
     in a throwaway repository can never touch the real release lease (F4). Missing, truncated or
     symlinked lease records are TAMPERED and everything fails closed.
   The lease length is fixed on purpose: a longer lease is not a fix. */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
const LEASE_MS=120000;
const now=()=>Date.now(), sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const argv=process.argv.slice(2), cmd=argv[0], args=argv.slice(1);
const flag=f=>args.includes(f), opt=f=>{const i=args.indexOf(f);return i>=0?args[i+1]:undefined;};
const out=(code,msg,extra)=>{console.log(msg+(extra!==undefined?' '+JSON.stringify(extra):''));process.exit(code);};
const git=a=>execFileSync('git',a,{stdio:['ignore','pipe','pipe']}).toString();
let TOP,COMMON;
try{TOP=git(['rev-parse','--show-toplevel']).trim();COMMON=git(['rev-parse','--path-format=absolute','--git-common-dir']).trim();}
catch(e){out(2,'E-NO-REPO (run inside the repository whose writer you are)');}
const D=path.join(COMMON,'ck-writer'), J=path.join(D,'journal.ndjson'), LEGACY=path.join(TOP,'.release-writer.lock');
const genF=n=>path.join(D,'gen-'+n+'.json'), relF=n=>path.join(D,'released-'+n+'.json'), beatF=n=>path.join(D,'beat-'+n);
function dirSafe(create){ let st=null; try{st=fs.lstatSync(D);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(st&&(st.isSymbolicLink()||!st.isDirectory()))return false;
  if(!st&&create)fs.mkdirSync(D,{mode:0o700}); return true; }
const readJSON=f=>{try{if(fs.lstatSync(f).isSymbolicLink())return null;return JSON.parse(fs.readFileSync(f,'utf8'));}catch(e){return null;}};
const gens=()=>{try{return fs.readdirSync(D).map(f=>/^gen-(\d+)\.json$/.exec(f)).filter(Boolean).map(m=>+m[1]).sort((a,b)=>a-b);}catch(e){return[];}};
const cfgGen=()=>{try{return +git(['config','--get','ck.writerGeneration']).trim()||0;}catch(e){return 0;}};
const head=()=>{try{return git(['rev-parse','HEAD']).trim();}catch(e){return null;}};
function journal(ev){ if(!dirSafe(true))return; fs.appendFileSync(J,JSON.stringify({at:new Date().toISOString(),...ev,pid:process.pid,ppid:process.ppid})+'\n'); }
const beatOf=(n,g)=>{try{return +fs.readFileSync(beatF(n),'utf8')||g.started_at;}catch(e){return g.started_at;}};
const tmpF=()=>path.join(D,'.tmp-'+process.pid+'-'+crypto.randomBytes(6).toString('hex'));
/* publish(): write complete content to a private temp file, then link() it to the target name — link
   fails with EEXIST if the name exists, so creation is an atomic compare-and-swap and no reader can ever
   observe a half-written record. */
function publish(f,content){const t=tmpF();fs.writeFileSync(t,content,{mode:0o600});try{fs.linkSync(t,f);}finally{fs.unlinkSync(t);}}
const beat=n=>{const t=tmpF();fs.writeFileSync(t,String(now()),{mode:0o600});fs.renameSync(t,beatF(n));};
function state(){
  const legacy=fs.existsSync(LEGACY);
  if(!dirSafe(false))return{s:'TAMPERED',N:0,legacy,why:'lease directory is a symlink or not a directory: '+D};
  const cg=cfgGen(), gs=gens(), N=gs.length?gs[gs.length-1]:0;   /* config first: writers publish gen-N before bumping it */
  if(gs.some((g,i)=>g!==i+1))return{s:'TAMPERED',N,legacy,why:'lease record gap (generations present: '+gs.join(',')+')'};
  if(cg>N)return{s:'TAMPERED',N,legacy,why:'git config ck.writerGeneration='+cg+' but lease records stop at '+N+' (records deleted)'};
  if(N===0)return{s:'FREE',N,legacy};
  const g=readJSON(genF(N)); if(!g||g.generation!==N)return{s:'TAMPERED',N,legacy,why:'gen-'+N+' unreadable, symlinked or inconsistent'};
  if(fs.existsSync(relF(N)))return{s:'RELEASED',N,g,legacy};
  const age=now()-beatOf(N,g); return{s:age>LEASE_MS?'STALE':'LIVE',N,g,age,legacy};
}
const tokenGen=tok=>{ if(!/^[0-9a-f]{64}$/.test(tok||''))return 0; const h=sha(tok);
  for(const n of gens().reverse()){const g=readJSON(genF(n));if(g&&g.token_sha256===h)return n;} return 0; };
const TOK=()=>process.env.CK_WRITER_TOKEN||'';
const successors=from=>gens().filter(n=>n>from).map(n=>{const g=readJSON(genF(n))||{};
  return{generation:n,label:g.label,how:g.takeover_of?'TAKEOVER of '+g.takeover_of:'ACQUIRE',at:new Date(g.started_at||0).toISOString(),reason:g.reason||null};});
function ownerFresh(){ const st=state(), tg=tokenGen(TOK());
  if(st.s==='TAMPERED')return{ok:false,why:'E-LEASE-TAMPERED '+st.why};
  if(!tg)return{ok:false,why:'E-NO-LEASE (no valid writer token in CK_WRITER_TOKEN)'};
  if(tg!==st.N)return{ok:false,lost:true,why:'E-LEASE-LOST (generation '+tg+' was superseded: '+JSON.stringify(successors(tg))+')'};
  if(st.s==='RELEASED')return{ok:false,why:'E-LEASE-RELEASED (generation '+tg+' was released)'};
  if(st.s==='STALE')return{ok:false,why:'E-LEASE-STALE (generation '+tg+' idle '+st.age+' ms — resume explicitly with refresh first)'};
  beat(st.N); return{ok:true,N:st.N,label:st.g.label}; }
function guardStatus(){ const hook=path.join(COMMON,'hooks','reference-transaction'), pinned=path.join(D,'bin','writer_lock.js');
  let hp='';try{hp=git(['config','--get','core.hooksPath']).trim();}catch(e){}
  const ok=!hp&&fs.existsSync(hook)&&fs.readFileSync(hook,'utf8').includes(pinned)&&fs.existsSync(pinned);
  const tracked=path.join(TOP,'backend','scripts','writer_lock.js');
  const drift=ok&&fs.existsSync(tracked)&&sha(fs.readFileSync(tracked))!==sha(fs.readFileSync(pinned));
  return (ok?'GUARD=ACTIVE':'GUARD=INACTIVE'+(hp?' (core.hooksPath overrides .git/hooks)':''))+(drift?' GUARD_DRIFT=pinned copy differs from tracked writer_lock.js':''); }

if(!cmd)out(2,'USAGE: writer_lock.js acquire <label> [--takeover-stale --expect-generation N --reason TEXT] | refresh | release | status | check | journal | dir | install-guard | retire-legacy --reason TEXT [--legacy-session ID] | ref-guard <state>   (token: CK_WRITER_TOKEN)');
if(cmd==='dir')out(0,D);
if(cmd==='status'){ const st=state();
  out(0,'LOCK_STATE='+st.s+(st.N?' GENERATION='+st.N:'')+(st.g?' OWNER_LABEL='+st.g.label+(st.age!==undefined?' AGE_MS='+st.age:''):'')+(st.why?' WHY='+st.why:'')+(st.legacy?' LEGACY_LOCK=PRESENT':'')+' '+guardStatus()); }
if(cmd==='journal'){ let l=[];try{l=fs.readFileSync(J,'utf8').trim().split('\n');}catch(e){} console.log(l.slice(-(+opt('--tail')||40)).join('\n')); process.exit(0); }
if(cmd==='check'){ const r=ownerFresh(); out(r.ok?0:3,r.ok?'WRITER_OK GENERATION='+r.N:r.why); }
if(cmd==='ref-guard'){ const phase=args[0]; let lines=[];
  try{lines=fs.readFileSync(0,'utf8').trim().split('\n').filter(Boolean);}catch(e){}
  if(phase!=='prepared'){ if(phase==='committed'&&lines.length)journal({event:'REF_COMMITTED',refs:lines.slice(0,20)}); process.exit(0); }
  const r=ownerFresh();
  journal({event:r.ok?'REF_MOVE':'REF_MOVE_REFUSED',generation:r.N||tokenGen(TOK())||null,why:r.ok?undefined:r.why,refs:lines.slice(0,20)});
  if(!r.ok){console.error('CK WRITER GUARD: ref update refused — '+r.why+'\n  '+lines.join('\n  '));process.exit(1);}
  process.exit(0); }
if(cmd==='acquire'){
  const label=args[0]; if(!label||label.startsWith('--'))out(2,'USAGE: acquire <label> [--takeover-stale --expect-generation N --reason TEXT]');
  const st=state(), tg=tokenGen(TOK());
  if(st.s==='TAMPERED'){journal({event:'ACQUIRE_REFUSED_TAMPERED',label,why:st.why});out(4,'E-LEASE-TAMPERED '+st.why+' (fail closed; inspect '+D+')');}
  if(st.s==='LIVE'){ if(tg===st.N){beat(st.N);out(0,'LOCK_HELD (current token, generation '+st.N+')');}
    journal({event:'ACQUIRE_REFUSED_LIVE',label,owner:st.g.label,generation:st.N});
    out(3,'E-WRITER-COLLISION (another writer holds the live lease)',{owner:st.g.label,generation:st.N,age_ms:st.age}); }
  let takeover=null;
  if(st.s==='STALE'){
    if(tg===st.N){beat(st.N);journal({event:'RESUME',generation:st.N,label:st.g.label,gap_ms:st.age});out(0,'LOCK_RESUMED',{generation:st.N,gap_ms:st.age});}
    const exp=+opt('--expect-generation'), reason=opt('--reason');
    if(!flag('--takeover-stale')){journal({event:'ACQUIRE_REFUSED_STALE',label,owner:st.g.label,generation:st.N,age_ms:st.age});
      out(5,'E-LOCK-STALE (explicit takeover required: --takeover-stale --expect-generation '+st.N+' --reason "<why>")',{owner:st.g.label,generation:st.N,age_ms:st.age});}
    if(exp!==st.N||!reason){journal({event:'TAKEOVER_REFUSED',label,expected:exp||null,current:st.N,reason:reason||null});
      out(5,'E-TAKEOVER-REFUSED (a takeover must name the displaced generation '+st.N+' and give --reason)');}
    takeover={of:st.N,displaced_label:st.g.label,gap_ms:st.age,reason};
  }
  if(st.legacy){journal({event:'ACQUIRE_REFUSED_LEGACY',label});out(6,'E-LEGACY-LOCK-PRESENT (retire it explicitly: retire-legacy --reason TEXT)');}
  const N=st.N+1, token=crypto.randomBytes(32).toString('hex');
  let dirty='';try{dirty=git(['status','--porcelain']).trim();}catch(e){}
  const rec={generation:N,label,executor:process.env.CK_EXECUTOR||'unspecified',pid:process.pid,started_at:now(),token_sha256:sha(token),
    base_commit:head(),worktree_clean:!dirty,worktree_dirty:dirty?dirty.split('\n').slice(0,20):[],prev_state:st.s,
    takeover_of:takeover?takeover.of:null,displaced_label:takeover?takeover.displaced_label:null,gap_ms:takeover?takeover.gap_ms:null,reason:takeover?takeover.reason:null};
  dirSafe(true);
  try{publish(genF(N),JSON.stringify(rec,null,1));}
  catch(e){ if(e.code==='EEXIST'){journal({event:'ACQUIRE_LOST_RACE',label,generation:N});out(3,'E-WRITER-COLLISION (lost the atomic race for generation '+N+')');} throw e; }
  beat(N); execFileSync('git',['config','ck.writerGeneration',String(N)]);
  journal({event:takeover?'TAKEOVER':'ACQUIRE',label,generation:N,...(takeover?{of:takeover.of,displaced_label:takeover.displaced_label,gap_ms:takeover.gap_ms,reason:takeover.reason}:{}),base_commit:rec.base_commit,worktree_clean:rec.worktree_clean});
  console.log('LOCK_ACQUIRED '+JSON.stringify({generation:N,label,takeover_of:rec.takeover_of}));
  console.log('TOKEN='+token); process.exit(0);
}
if(cmd==='refresh'){ const st=state(), tg=tokenGen(TOK());
  if(st.s==='TAMPERED'){journal({event:'REFRESH_REFUSED_TAMPERED',why:st.why});out(4,'E-LEASE-TAMPERED '+st.why);}
  if(!tg){journal({event:'REFRESH_REFUSED_UNKNOWN_TOKEN'});out(3,'E-NOT-OWNER (token matches no lease generation)');}
  if(tg!==st.N){const s=successors(tg);journal({event:'LEASE_LOST_NOTICE',generation:tg,current:st.N,successors:s});out(7,'E-LEASE-LOST (generation '+tg+' was superseded)',s);}
  if(st.s==='RELEASED'){journal({event:'REFRESH_REFUSED_RELEASED',generation:tg});out(7,'E-LEASE-RELEASED (a released generation cannot be resumed; acquire a new one)');}
  beat(st.N); if(st.s==='STALE')journal({event:'RESUME',generation:st.N,label:st.g.label,gap_ms:st.age});
  out(0,st.s==='STALE'?'LOCK_RESUMED':'LOCK_REFRESHED',{generation:st.N,gap_ms:st.age}); }
if(cmd==='release'){ const st=state(), tg=tokenGen(TOK());
  if(st.s==='TAMPERED'){journal({event:'RELEASE_REFUSED_TAMPERED',why:st.why});out(4,'E-LEASE-TAMPERED '+st.why);}
  if(st.s==='FREE')out(0,'NOTHING_TO_RELEASE');
  if(tg!==st.N||st.s==='RELEASED'){
    journal({event:'FOREIGN_RELEASE_REFUSED',claimed_label:args[0]||null,token_generation:tg||null,current:st.N,owner:st.g&&st.g.label,state:st.s});
    out(3,'E-NOT-OWNER (only the current lease owner may release; the attempt is recorded)',{current:st.N,owner:st.g&&st.g.label,state:st.s}); }
  try{publish(relF(st.N),JSON.stringify({generation:st.N,released_at:now(),head:head()}));}
  catch(e){ if(e.code==='EEXIST')out(3,'E-NOT-OWNER (generation already released)'); throw e; }
  journal({event:'RELEASE',generation:st.N,label:st.g.label,head:head()}); out(0,'LOCK_RELEASED',{generation:st.N}); }
if(cmd==='install-guard'){ const r=ownerFresh(); if(!r.ok)out(3,'E-NOT-OWNER '+r.why);
  let hp='';try{hp=git(['config','--get','core.hooksPath']).trim();}catch(e){}
  if(hp)out(4,'E-GUARD-HOOKSPATH (core.hooksPath='+hp+' would bypass .git/hooks; refusing)');
  const bin=path.join(D,'bin'), pinned=path.join(bin,'writer_lock.js'), hooks=path.join(COMMON,'hooks'), hook=path.join(hooks,'reference-transaction');
  if(fs.existsSync(hook)&&!fs.readFileSync(hook,'utf8').includes('CK WRITER GUARD'))out(4,'E-GUARD-FOREIGN-HOOK (an unrelated reference-transaction hook exists; not overwriting)');
  fs.mkdirSync(bin,{recursive:true,mode:0o700}); fs.copyFileSync(__filename,pinned); fs.mkdirSync(hooks,{recursive:true});
  fs.writeFileSync(hook,'#!/bin/sh\n# CK WRITER GUARD — installed by writer_lock.js install-guard. Every ref update in this repository must be\n# made by the current, fresh lease owner (CK_WRITER_TOKEN). Refusals and moves are journaled.\nexec node "'+pinned+'" ref-guard "$1"\n',{mode:0o755});
  journal({event:'GUARD_INSTALLED',generation:r.N,pinned_sha256:sha(fs.readFileSync(pinned))}); out(0,'GUARD_INSTALLED '+guardStatus()); }
if(cmd==='retire-legacy'){ const reason=opt('--reason'); if(!reason)out(2,'USAGE: retire-legacy --reason TEXT [--legacy-session ID]');
  if(!fs.existsSync(LEGACY))out(0,'NO_LEGACY_LOCK');
  const raw=fs.readFileSync(LEGACY,'utf8'); let j=null;try{j=JSON.parse(raw);}catch(e){}
  const live=j&&j.LAST_HEARTBEAT&&now()-j.LAST_HEARTBEAT<=LEASE_MS;
  if(live&&opt('--legacy-session')!==j.SESSION_ID){journal({event:'LEGACY_RETIRE_REFUSED',reason});out(3,'E-LEGACY-LIVE (a live legacy lease can only be retired by naming its session)');}
  journal({event:'LEGACY_RETIRED',reason,legacy:raw,legacy_state:live?'LIVE':'STALE_OR_MALFORMED'}); fs.unlinkSync(LEGACY); out(0,'LEGACY_RETIRED'); }
out(2,'E-UNKNOWN-COMMAND');
