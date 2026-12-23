#!/usr/bin/env node
/* CYBERKIDZ closure mechanics — CLOSURE-SPECIFICATIONS.md v1.0 (§096 · §097 · §098).
   Works on the repository in the current directory; records live in .gate-runs/closure/ (ignored, never tracked).
     lock                    §097: refuse unless clean + guard ACTIVE; record commit, tree, branch, every ref, writer, journal
     verify-lock             §097: compare the live repository with the lock (G-1 branch switch included)
     verify-096 <r1> <r2>    §096: two distinct GREEN bound runs of the locked candidate, same phases and totals, lock intact
     manifest                §098: identity manifest (commit, tree, branch, refs) for a package
     verify-098 <identity>   §098: restored identity equals the manifest; no tracked file references an old workspace path */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
const out=(c,m)=>{console.log(m);process.exit(c);};
let REPO;try{REPO=execFileSync('git',['rev-parse','--show-toplevel'],{stdio:['ignore','pipe','pipe']}).toString().trim();}catch(e){out(2,'E-NO-REPO');}
const git=a=>execFileSync('git',a,{cwd:REPO,stdio:['ignore','pipe','pipe']}).toString();
const DIR=path.join(REPO,'.gate-runs','closure'), LOCK=path.join(DIR,'source-lock.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const refs=()=>{const o={};for(const l of git(['for-each-ref','--format=%(refname) %(objectname) %(*objectname)']).split('\n').filter(Boolean)){const [r,x,p]=l.split(' ');o[r]=p||x;}return o;};
const identity=()=>{let b;try{b=git(['symbolic-ref','HEAD']).trim();}catch(e){b='DETACHED';}return{commit:git(['rev-parse','HEAD']).trim(),tree:git(['rev-parse','HEAD^{tree}']).trim(),branch:b,refs:refs()};};
const journalText=()=>{try{return fs.readFileSync(path.join(git(['rev-parse','--path-format=absolute','--git-common-dir']).trim(),'ck-writer','journal.ndjson'),'utf8');}catch(e){return '';}};
const writer=()=>{let s='UNKNOWN';try{s=execFileSync('node',[path.join(REPO,'backend','scripts','writer_lock.js'),'status'],{cwd:REPO,stdio:['ignore','pipe','pipe']}).toString().trim();}catch(e){}
  return{status:s,generation:(/GENERATION=(\d+)/.exec(s)||[])[1]||null,label:(/OWNER_LABEL=(\S+)/.exec(s)||[])[1]||null,guard:/GUARD=ACTIVE/.test(s)?'ACTIVE':'INACTIVE'};};
const OWNERSHIP=new Set(['TAKEOVER','ACQUIRE','RELEASE','REF_MOVE','REF_COMMITTED','GUARD_INSTALLED','LEGACY_RETIRED']);
function verifyLock(){ if(!fs.existsSync(LOCK))return{fails:['no source lock recorded'],warns:[]};
  const L=JSON.parse(fs.readFileSync(LOCK,'utf8')),N=identity(),fails=[],warns=[];
  if(N.commit!==L.commit)fails.push('HEAD commit '+N.commit.slice(0,12)+' is not the locked '+L.commit.slice(0,12));
  if(N.tree!==L.tree)fails.push('tree changed');
  if(N.branch!==L.branch)fails.push('checked-out branch '+N.branch+' is not the locked '+L.branch+' (G-1: plain branch switch)');
  for(const r of new Set([...Object.keys(L.refs),...Object.keys(N.refs)]))if(L.refs[r]!==N.refs[r])fails.push('ref '+r+' '+((L.refs[r]||'absent').slice(0,12))+' → '+((N.refs[r]||'absent').slice(0,12)));
  const st=git(['status','--porcelain']);if(st.trim())fails.push('tree/index not clean: '+st.trim().split('\n').slice(0,3).join(' | '));
  const w=writer();if(w.guard!=='ACTIVE')fails.push('writer guard not active');
  const lines=journalText().split('\n').filter(Boolean);
  if(sha(lines.slice(0,L.journal.lines).join('\n')+(L.journal.lines?'\n':''))!==L.journal.prefix_sha256)fails.push('writer journal history changed before the lock point');
  for(const l of lines.slice(L.journal.lines)){let e={};try{e=JSON.parse(l);}catch(x){fails.push('unreadable journal line after the lock');continue;}
    if(OWNERSHIP.has(e.event))fails.push('writer journal after the lock: '+e.event+(e.label?' by '+e.label:'')+(e.generation?' (generation '+e.generation+')':''));
    else if(e.event==='REF_MOVE_REFUSED')warns.push('refused ref-move attempt after the lock at '+e.at);}
  return{fails,warns,lock:L};}
const cmd=process.argv[2];
if(cmd==='lock'){ if(git(['status','--porcelain']).trim())out(4,'E-LOCK-REFUSED: the tree is not clean');
  const w=writer();if(w.guard!=='ACTIVE')out(4,'E-LOCK-REFUSED: the writer guard is not active');
  const j=journalText();const rec={spec:'CLOSURE-SPECIFICATIONS §097 v1.0',created_at:new Date().toISOString(),...identity(),writer:w,journal:{lines:j.split('\n').filter(Boolean).length,prefix_sha256:sha(j)}};
  fs.mkdirSync(DIR,{recursive:true});const txt=JSON.stringify(rec,null,1);fs.writeFileSync(LOCK,txt);
  out(0,'LOCKED '+rec.commit+' tree '+rec.tree+' branch '+rec.branch+' refs '+Object.keys(rec.refs).length+' writer generation '+w.generation+' · record sha256 '+sha(txt));}
if(cmd==='verify-lock'){const r=verifyLock();r.warns.forEach(x=>console.log('WARN '+x));r.fails.forEach(x=>console.log('FAIL '+x));out(r.fails.length?1:0,r.fails.length?'§097 SOURCE LOCK: VIOLATED':'§097 SOURCE LOCK: INTACT');}
if(cmd==='verify-096'){const [a,b]=process.argv.slice(3);const fails=[];const L=verifyLock();fails.push(...L.fails.map(x=>'lock: '+x));
  if(!a||!b||a===b)fails.push('two distinct run ids are required');
  const man=(()=>{try{return JSON.parse(fs.readFileSync(path.join(REPO,'backend','FINAL_TEST_MANIFEST.json'),'utf8'));}catch(e){return{phases:[]};}})();
  const runs=[a,b].map(id=>{try{return{id,v:JSON.parse(fs.readFileSync(path.join(REPO,'.gate-runs',id||'-','verdict.json'),'utf8'))};}catch(e){fails.push('run '+id+': no bound verdict');return{id,v:null};}});
  for(const r of runs){if(!r.v)continue;
    if(r.v.status!=='GREEN')fails.push('run '+r.id+': '+r.v.status);
    if(L.lock&&(r.v.source.head!==L.lock.commit||r.v.source.tree!==L.lock.tree))fails.push('run '+r.id+': not a run of the locked candidate');
    if(r.v.phases_recorded!==r.v.phases_expected||r.v.phases_expected!==man.phases.length)fails.push('run '+r.id+': phase set incomplete or not the manifest\'s');}
  if(runs[0].v&&runs[1].v&&runs[0].v.tests_passed!==runs[1].v.tests_passed)fails.push('counted totals differ: '+runs[0].v.tests_passed+' vs '+runs[1].v.tests_passed);
  const rec={spec:'CLOSURE-SPECIFICATIONS §096 v1.0',decided_at:new Date().toISOString(),candidate:L.lock?{commit:L.lock.commit,tree:L.lock.tree}:null,
    runs:runs.map(r=>({id:r.id,status:r.v&&r.v.status,phases:r.v&&r.v.phases_recorded,tests:r.v&&r.v.tests_passed})),warnings:L.warns,result:fails.length?'FAIL':'PASS',failures:fails};
  fs.mkdirSync(DIR,{recursive:true});fs.writeFileSync(path.join(DIR,'096-record.json'),JSON.stringify(rec,null,1));
  fails.forEach(x=>console.log('FAIL '+x));out(fails.length?1:0,'§096 FINAL CLOSURE GATE: '+rec.result+(fails.length?'':' — '+runs.map(r=>r.id).join(' + ')+', '+runs[0].v.tests_passed+' counted tests each'));}
if(cmd==='manifest')out(0,JSON.stringify({spec:'CLOSURE-SPECIFICATIONS §098 v1.0 identity',...identity()},null,1));
if(cmd==='verify-098'){const f=process.argv[3];let M;try{M=JSON.parse(fs.readFileSync(f,'utf8'));}catch(e){out(2,'E-NO-IDENTITY');}
  const N=identity(),fails=[];for(const k of ['commit','tree','branch'])if(N[k]!==M[k])fails.push(k+' '+N[k]+' is not the manifest\'s '+M[k]);
  for(const r of new Set([...Object.keys(M.refs||{}),...Object.keys(N.refs)]))if((M.refs||{})[r]!==N.refs[r])fails.push('ref '+r+' differs from the manifest');
  /* code the build or gate could execute must not depend on an old workspace (patterns assembled at runtime so this file does not match itself) */
  const OLD=['<builder-workspace>/'+'closure','<builder-workspace>/'+'restore'];
  let hits='';try{hits=git(['grep','-I','-l','-e',OLD[0],'-e',OLD[1],'--','*.js','*.sh','*.py','*.html',':!evidence/**']);}catch(e){}
  if(hits.trim())fails.push('tracked files reference an old workspace path: '+hits.trim().split('\n').join(', '));
  fails.forEach(x=>console.log('FAIL '+x));out(fails.length?1:0,fails.length?'§098 IDENTITY: MISMATCH':'§098 IDENTITY: VERIFIED '+N.commit);}
out(2,'USAGE: closure.js lock | verify-lock | verify-096 <run1> <run2> | manifest | verify-098 <identity.json>');
