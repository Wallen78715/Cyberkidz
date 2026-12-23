/* S-BIND — the gate verdict itself under attack (Repair 1). A verdict must be bound to ONE actual
   execution of the exact source; a pile of PASS files, a stale or foreign record, altered output, a
   different source, a changed manifest or a phase that dirtied the tree must all fail closed.
   Synthetic runs live in a private temp runs dir; the real .gate-runs/ is never touched. */
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),{execFileSync,spawnSync}=require('child_process');
const GR=path.join(__dirname,'..','scripts','gate_run.js'),REPO=path.join(__dirname,'..','..');
const MF=path.join(__dirname,'..','FINAL_TEST_MANIFEST.json');
const man=JSON.parse(fs.readFileSync(MF,'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');const msha=sha(fs.readFileSync(MF));
const git=a=>execFileSync('git',a,{cwd:REPO}).toString().trim();
const HEAD=git(['rev-parse','HEAD']),TREE=git(['rev-parse','HEAD^{tree}']);
const RUNS=fs.mkdtempSync(path.join(os.tmpdir(),'ck-bind-'));
const verdict=id=>{const r=spawnSync('node',[GR,'verdict',id],{env:{...process.env,CK_GATE_RUNS_DIR:RUNS,NODE_OPTIONS:''},encoding:'utf8'});return{code:r.status,out:(r.stdout||'')+(r.stderr||'')};};
const logFor=p=>p.evidence==='exit-code'?'synthetic exit-code phase\n':p.evidence==='measured'?'MEASURED '+p.expect+'/'+p.expect+'\n'
  :Array.from({length:p.expect},(_,i)=>'PASS  case '+(i+1)).join('\n')+'\n\nSYNTH: '+p.expect+'/'+p.expect+' ALL PASS\n';
function makeRun(id,o={}){const dir=path.join(RUNS,id);for(const d of['phases','out','evidence'])fs.mkdirSync(path.join(dir,d),{recursive:true});
  if(!o.noRun)fs.writeFileSync(path.join(dir,'run.json'),JSON.stringify({run_id:id,source:o.runSource||{head:HEAD,tree:TREE,clean:true},manifest_sha256:msha}));
  for(const p of man.phases){const txt=logFor(p);fs.writeFileSync(path.join(dir,'out',p.id+'.log'),txt);
    fs.writeFileSync(path.join(dir,'phases',p.id+'.json'),JSON.stringify({run_id:id,phase:p.id,expected:p.expect,exit_code:0,log:'out/'+p.id+'.log',
      log_sha256:sha(txt),source_head:HEAD,source_tree:TREE,tree_clean_after:true,verdict:'PASS'}));}
  return dir;}
const edit=(dir,ph,f)=>{const pf=path.join(dir,'phases',ph+'.json');const r=JSON.parse(fs.readFileSync(pf));f(r);fs.writeFileSync(pf,JSON.stringify(r));};
const R=[];const t=(n,ok)=>R.push([n,!!ok]);let d,v;
t('precondition: tracked tree is clean (otherwise every verdict below would fail for the wrong reason)',git(['status','--porcelain'])==='');
makeRun('bind-good-000001');v=verdict('bind-good-000001');
t('positive control: one complete, consistent run of this exact source → GREEN',v.code===0&&/GATE: GREEN/.test(v.out));
makeRun('bind-norun-00001',{noRun:true});v=verdict('bind-norun-00001');
t('a directory of PASS records with no run behind it → fails closed',v.code===2&&/RUN INCOMPLETE/.test(v.out));
d=makeRun('bind-miss-000001');fs.unlinkSync(path.join(d,'phases','S-PIN.json'));v=verdict('bind-miss-000001');
t('a phase never executed in this run → RUN INCOMPLETE (missing execution fails closed)',v.code===2&&/NOT EXECUTED: S-PIN/.test(v.out));
d=makeRun('bind-stale-00001');edit(d,'S-SOAK',r=>r.run_id='20260101T000000Z-0ldrun00');v=verdict('bind-stale-00001');
t('a record from another run mixed in → RED',v.code===1&&/S-SOAK: record belongs to run/.test(v.out));
d=makeRun('bind-alter-00001');fs.appendFileSync(path.join(d,'out','S-INT.log'),'edited later\n');v=verdict('bind-alter-00001');
t('captured output altered after recording → RED',v.code===1&&/S-INT: captured output altered/.test(v.out));
d=makeRun('bind-lie-0000001');{const txt='PASS  a\nFAIL  NO_PIN_IN_AUDIT\n\nPIN KDF: 20/21 FAILURES\n';fs.writeFileSync(path.join(d,'out','S-PIN.log'),txt);edit(d,'S-PIN',r=>r.log_sha256=sha(txt));}
v=verdict('bind-lie-0000001');
t('a PASS record whose own captured output shows a failure → RED (counts re-derived, never trusted)',v.code===1&&/S-PIN: evidence does not show/.test(v.out));
d=makeRun('bind-src-0000001');edit(d,'S-XFAM',r=>r.source_head='0'.repeat(40));v=verdict('bind-src-0000001');
t('a phase executed against a different source → RED',v.code===1&&/S-XFAM: executed against a different source/.test(v.out));
makeRun('bind-osrc-000001',{runSource:{head:'1'.repeat(40),tree:TREE,clean:true}});v=verdict('bind-osrc-000001');
t('a verdict requested on a source that is not the run source → RED',v.code===1&&/source is not the run source/.test(v.out));
d=makeRun('bind-mani-000001');{const rj=path.join(d,'run.json');const j=JSON.parse(fs.readFileSync(rj));j.manifest_sha256='f'.repeat(64);fs.writeFileSync(rj,JSON.stringify(j));}
v=verdict('bind-mani-000001');t('manifest changed after the run began → RED',v.code===1&&/manifest changed/.test(v.out));
d=makeRun('bind-extra-00001');fs.writeFileSync(path.join(d,'phases','S-FAKE.json'),'{}');v=verdict('bind-extra-00001');
t('an unexpected extra phase record → RED',v.code===1&&/unexpected record S-FAKE/.test(v.out));
d=makeRun('bind-dirty-00001');edit(d,'S-SCALE',r=>r.tree_clean_after=false);v=verdict('bind-dirty-00001');
t('a phase that left the tracked tree dirty → RED (§011)',v.code===1&&/S-SCALE: left the tree dirty/.test(v.out));
const p=spawnSync('sh',[path.join(__dirname,'..','run_final_gate.sh'),'A'],{env:{...process.env,GATE_RUN:''},encoding:'utf8'});
t('a gate part refuses to execute outside a run',p.status===2&&/E-NO-RUN/.test(p.stdout));
fs.rmSync(RUNS,{recursive:true,force:true});
R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
const pass=R.filter(x=>x[1]).length;
console.log(`\nGATE BINDING: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
process.exit(pass===R.length?0:1);
