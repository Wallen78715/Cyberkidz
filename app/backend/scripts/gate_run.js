#!/usr/bin/env node
/* CK gate run binding — Repair 1 (gate reporting + run/verdict binding) and §011 (clean gate).
   A verdict is bound to ONE execution: a run id, the exact source (HEAD commit + tree, clean
   worktree), the manifest bytes, and one record per phase that carries the sha256 of that phase's
   captured output. The verdict re-derives every count from the captured output itself and fails
   closed on anything missing, stale, mixed, altered or dirty. A directory of PASS files is not a run.
   Usage: gate_run.js begin | record <run> <phase> <expected> <exit> <log> | verdict <run> | promote <run> */
'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{execFileSync}=require('child_process');
const BACKEND=path.join(__dirname,'..'), REPO=path.join(BACKEND,'..');
const RUNS=process.env.CK_GATE_RUNS_DIR||path.join(REPO,'.gate-runs');
const MANIFEST=path.join(BACKEND,'FINAL_TEST_MANIFEST.json');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const out=(code,msg)=>{console.log(msg);process.exit(code);};
const git=a=>execFileSync('git',a,{cwd:REPO}).toString();
function source(){ const st=git(['status','--porcelain']);
  return {head:git(['rev-parse','HEAD']).trim(),tree:git(['rev-parse','HEAD^{tree}']).trim(),clean:st.trim()==='',
          dirty:st.split('\n').filter(Boolean)}; }
function manifest(){ const raw=fs.readFileSync(MANIFEST); return {sha256:sha(raw),m:JSON.parse(raw)}; }
function runDir(id){ if(!/^[0-9A-Za-z-]{8,80}$/.test(id||''))out(2,'E-RUN-ID-INVALID'); return path.join(RUNS,id); }
function readRun(id){ const f=path.join(runDir(id),'run.json');
  if(!fs.existsSync(f))return null; try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch(e){return null;} }
/* Evidence of execution, re-derivable from captured output alone.
   count    : the suite's own "N/M ALL PASS" line AND exactly N "PASS  " lines AND no "FAIL  " line
   measured : a "MEASURED p/t" line written by the runner after evaluating the phase predicate
   exit-code: exit status 0 is the whole contract (declared in the manifest, e.g. S-SCALE) */
function derive(mode,txt){
  const fails=(txt.match(/^FAIL  .*$/mg)||[]);
  if(mode==='measured'){ const m=[...txt.matchAll(/^MEASURED (\d+)\/(\d+)$/mg)].pop();
    return m?{pass:+m[1],total:+m[2],fails}:{pass:null,total:null,fails}; }
  const m=[...txt.matchAll(/(\d+)\/(\d+) (ALL PASS|FAILURES)/g)].pop();
  return {pass:m?+m[1]:null,total:m?+m[2]:null,passLines:(txt.match(/^PASS  /mg)||[]).length,fails}; }
function satisfied(mode,expect,exit,d){
  if(exit!==0)return false;
  if(mode==='exit-code')return true;
  const e=Number(expect); if(!(e>0))return false;
  if(mode==='measured')return d.pass===e&&d.total===e;
  return d.pass===e&&d.total===e&&d.passLines===e&&d.fails.length===0; }
const phaseSpec=(m,id)=>m.phases.find(p=>p.id===id);

const cmd=process.argv[2];
if(cmd==='begin'){
  const src=source();
  if(!src.clean)out(4,'GATE: REFUSED — the tree is not clean before the run (§011 CLEAN BEFORE):\n  '+src.dirty.join('\n  '));
  const {sha256}=manifest();
  const id=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')+'-'+crypto.randomBytes(4).toString('hex');
  const dir=path.join(RUNS,id); for(const d of ['phases','out','evidence'])fs.mkdirSync(path.join(dir,d),{recursive:true});
  fs.writeFileSync(path.join(dir,'run.json'),JSON.stringify({run_id:id,started_at:new Date().toISOString(),
    source:{head:src.head,tree:src.tree,clean:true},manifest_sha256:sha256,
    runner_sha256:sha(fs.readFileSync(path.join(BACKEND,'run_final_gate.sh'))),
    controlled_clock_target:process.env.CK_GATE_CLOCK_TARGET||null,node:process.version,
    platform:process.platform+' '+require('os').release(),cpus:require('os').cpus().length},null,1));
  out(0,id);
}
if(cmd==='record'){
  const [id,phase,expected,exitS,log]=process.argv.slice(3); const exit=Number(exitS);
  const run=readRun(id); if(!run)out(2,'E-NO-RUN '+id);
  const {m}=manifest(); const spec=phaseSpec(m,phase);
  const mode=spec?(spec.evidence||'count'):'count';
  const txt=fs.existsSync(log)?fs.readFileSync(log):null;
  const d=txt?derive(mode,txt.toString()):{pass:null,total:null,fails:[],passLines:0};
  const src=source();
  const sameSource=src.head===run.source.head&&src.tree===run.source.tree;
  const ok=!!spec&&txt!==null&&String(expected)===String(spec.expect)&&satisfied(mode,expected,exit,d)&&src.clean&&sameSource;
  const rec={run_id:id,phase,part:spec?spec.part:null,mode,expected,exit_code:exit,measured:{pass:d.pass,total:d.total},
    fail_lines:d.fails,log:path.relative(runDir(id),log),log_sha256:txt?sha(txt):null,
    source_head:src.head,source_tree:src.tree,tree_clean_after:src.clean,dirty_after:src.dirty.slice(0,20),
    recorded_at:new Date().toISOString(),verdict:ok?'PASS':'FAIL'};
  fs.writeFileSync(path.join(runDir(id),'phases',phase+'.json'),JSON.stringify(rec,null,1));
  const cnt=mode==='exit-code'?'exit='+exit:(d.pass===null?'count=NONE (no summary line — crash or truncation)':'count='+d.pass+'/'+d.total);
  if(ok){console.log(phase+' PASS '+(mode==='exit-code'?'(exit 0)':d.pass+'/'+d.total));process.exit(0);}
  const why=[];
  if(!spec)why.push('phase not in manifest');
  if(spec&&String(expected)!==String(spec.expect))why.push('runner expects '+expected+' but manifest says '+spec.expect);
  if(!src.clean)why.push('tree dirty after phase: '+src.dirty.slice(0,5).join(' | '));
  if(!sameSource)why.push('source changed during the run');
  console.log(phase+' FAIL exit='+exit+' '+cnt+(why.length?' — '+why.join('; '):''));
  d.fails.forEach(f=>console.log('    '+f));
  if(txt&&(d.pass===null||d.fails.length===0))txt.toString().trim().split('\n').slice(-6).forEach(l=>console.log('    | '+l.slice(0,200)));
  console.log('    evidence: '+path.relative(REPO,log));
  process.exit(1);
}
if(cmd==='verdict'){
  const id=process.argv[3]; const dir=runDir(id); const run=readRun(id);
  if(!run)out(2,'GATE: RUN INCOMPLETE — no run '+id+' (fail closed: nothing was executed under this id)');
  const {sha256:msha,m}=manifest(); const fail=[],missing=[]; let tests=0;
  if(msha!==run.manifest_sha256)fail.push('manifest changed since the run began');
  const src=source();
  if(src.head!==run.source.head||src.tree!==run.source.tree)fail.push('source is not the run source (run '+run.source.head.slice(0,7)+', now '+src.head.slice(0,7)+')');
  if(!src.clean)fail.push('tree dirty now (§011 CLEAN AFTER): '+src.dirty.slice(0,5).join(' | '));
  const ids=new Set(m.phases.map(p=>p.id));
  const pdir=path.join(dir,'phases'); const files=fs.existsSync(pdir)?fs.readdirSync(pdir):[];
  for(const f of files)if(!f.endsWith('.json')||!ids.has(f.slice(0,-5)))fail.push('unexpected record '+f);
  for(const p of m.phases){
    const f=path.join(pdir,p.id+'.json'); if(!fs.existsSync(f)){missing.push(p.id+' (part '+p.part+')');continue;}
    let r; try{r=JSON.parse(fs.readFileSync(f,'utf8'));}catch(e){fail.push(p.id+': unreadable record');continue;}
    const mode=p.evidence||'count';
    if(r.run_id!==id)fail.push(p.id+': record belongs to run '+r.run_id);
    if(String(r.expected)!==String(p.expect))fail.push(p.id+': recorded expectation '+r.expected+' ≠ manifest '+p.expect);
    if(r.source_head!==run.source.head||r.source_tree!==run.source.tree)fail.push(p.id+': executed against a different source');
    if(r.tree_clean_after!==true)fail.push(p.id+': left the tree dirty');
    const lf=r.log?path.join(dir,r.log):null;
    if(!lf||!lf.startsWith(dir+path.sep)||!fs.existsSync(lf)){fail.push(p.id+': captured output missing');continue;}
    const txt=fs.readFileSync(lf);
    if(sha(txt)!==r.log_sha256){fail.push(p.id+': captured output altered after recording');continue;}
    const d=derive(mode,txt.toString());
    if(!satisfied(mode,p.expect,r.exit_code,d))fail.push(p.id+': evidence does not show '+p.expect+'/'+p.expect+' (exit '+r.exit_code+', derived '+d.pass+'/'+d.total+(d.fails.length?', '+d.fails.length+' FAIL line(s)':'')+')');
    else if(r.verdict!=='PASS')fail.push(p.id+': recorded FAIL');
    tests+=mode==='exit-code'?0:(d.pass||0);
  }
  const status=missing.length?'RUN INCOMPLETE':(fail.length?'RED':'GREEN');
  const v={run_id:id,status,source:run.source,phases_expected:m.phases.length,phases_recorded:m.phases.length-missing.length,
    tests_passed:tests,missing,failures:fail,decided_at:new Date().toISOString()};
  fs.writeFileSync(path.join(dir,'verdict.json'),JSON.stringify(v,null,1));
  console.log('RUN '+id+' · source '+run.source.head.slice(0,12)+' tree '+run.source.tree.slice(0,12));
  console.log('PHASES expected='+m.phases.length+' executed-in-this-run='+(m.phases.length-missing.length)+' failed='+fail.length);
  missing.forEach(x=>console.log('  NOT EXECUTED: '+x)); fail.forEach(x=>console.log('  FAIL: '+x));
  if(missing.length)out(2,'GATE: RUN INCOMPLETE — NOT PASS (fail closed)');
  if(fail.length)out(1,'GATE: RED');
  out(0,'GATE: GREEN — '+m.phases.length+'/'+m.phases.length+' phases executed in run '+id+', '+tests+' counted tests, clean before and after');
}
if(cmd==='promote'){
  /* §011: tracked evidence changes ONLY by this explicit step, never by verification itself. */
  const id=process.argv[3]; const dir=runDir(id); let v=null;
  try{v=JSON.parse(fs.readFileSync(path.join(dir,'verdict.json'),'utf8'));}catch(e){}
  if(!v||v.status!=='GREEN')out(5,'E-PROMOTE-REFUSED: run '+id+' has no GREEN verdict');
  const src=source();
  if(src.head!==v.source.head||src.tree!==v.source.tree||!src.clean)out(5,'E-PROMOTE-REFUSED: the tree is not the clean run source');
  const map=[['CK-HARDEN-02-SCALE-RECORD.json','CK-HARDEN-02-SCALE-RECORD.json'],['CK-HARDEN-02-SOAK-RECORD.json','CK-HARDEN-02-SOAK-RECORD.json'],
             ['client-build/build-evidence.json','client/.build-evidence.json']];
  for(const [from,to] of map){ const f=path.join(dir,'evidence',from); if(!fs.existsSync(f))out(5,'E-PROMOTE-REFUSED: run evidence missing: '+from);
    const j=JSON.parse(fs.readFileSync(f,'utf8'));
    j.provenance={promoted_from_run:id,source_head:v.source.head,source_tree:v.source.tree,verdict:'GREEN'};
    fs.writeFileSync(path.join(REPO,to),JSON.stringify(j,null,1)+'\n'); console.log('PROMOTED '+from+' -> '+to); }
  out(0,'PROMOTION DONE — review the diff and commit it explicitly; the next gate must run on that new commit');
}
out(2,'USAGE: gate_run.js begin | record <run> <phase> <expected> <exit> <log> | verdict <run> | promote <run>');
