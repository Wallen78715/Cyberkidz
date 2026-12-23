/* S-CLOSURE — the §096/§097/§098 mechanics under attack, in throwaway repositories (never the real one). Each check
   must refuse its hostile case; a clean specimen must pass (positive controls). */
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),{spawnSync,execFileSync}=require('child_process');
const SCRIPTS=path.join(__dirname,'..','scripts');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);const tmp=[];
const G=(d,a,env)=>spawnSync('git',['-c','user.name=t','-c','user.email=t@x',...a],{cwd:d,env:{...process.env,...(env||{})},encoding:'utf8'});
const C=(d,a,env)=>{const r=spawnSync('node',[path.join(d,'backend','scripts','closure.js'),...a],{cwd:d,env:{...process.env,...(env||{})},encoding:'utf8'});return{code:r.status,out:(r.stdout||'')+(r.stderr||'')};};
function mkrepo(){const d=fs.mkdtempSync(path.join(os.tmpdir(),'ck-cl-'));tmp.push(d);
  fs.mkdirSync(path.join(d,'backend','scripts'),{recursive:true});
  for(const f of ['closure.js','writer_lock.js'])fs.copyFileSync(path.join(SCRIPTS,f),path.join(d,'backend','scripts',f));
  fs.writeFileSync(path.join(d,'backend','FINAL_TEST_MANIFEST.json'),JSON.stringify({phases:[{id:'P1'},{id:'P2'}]}));
  fs.writeFileSync(path.join(d,'.gitignore'),'.gate-runs/\n');fs.writeFileSync(path.join(d,'f.txt'),'x\n');
  G(d,['init','-q','-b','hardening/v1.1']);G(d,['add','-A']);G(d,['commit','-qm','c1']);G(d,['tag','-a','v1','-m','v1']);G(d,['branch','other']);
  const tok=(/^TOKEN=(\w+)$/m.exec(spawnSync('node',['backend/scripts/writer_lock.js','acquire','L'],{cwd:d,encoding:'utf8'}).stdout)||[])[1];
  spawnSync('node',['backend/scripts/writer_lock.js','install-guard'],{cwd:d,env:{...process.env,CK_WRITER_TOKEN:tok},encoding:'utf8'});
  return{d,tok};}
/* ── §097 source lock ── */
let r=mkrepo();let l=C(r.d,['lock']);
t('§097 PC: a clean, guarded specimen locks and verifies intact',l.code===0&&C(r.d,['verify-lock']).code===0);
r=mkrepo();C(r.d,['lock']);G(r.d,['tag','-f','-a','v1','-m','moved','other'],{CK_WRITER_TOKEN:r.tok});G(r.d,['commit','--allow-empty','-qm','c2'],{CK_WRITER_TOKEN:r.tok});
t('§097 a moved tag / moved branch is detected',C(r.d,['verify-lock']).code===1&&/ref refs\/(tags\/v1|heads\/hardening)/.test(C(r.d,['verify-lock']).out));
r=mkrepo();C(r.d,['lock']);G(r.d,['checkout','-q','other']);
t('§097 G-1: a plain branch switch (not stoppable by the git 2.43 hook) is detected',/G-1/.test(C(r.d,['verify-lock']).out));
r=mkrepo();C(r.d,['lock']);fs.writeFileSync(path.join(r.d,'f.txt'),'changed\n');
t('§097 a dirty tracked file is detected',/not clean/.test(C(r.d,['verify-lock']).out));
r=mkrepo();C(r.d,['lock']);fs.writeFileSync(path.join(r.d,'new.txt'),'x');
t('§097 an untracked file is detected',/not clean/.test(C(r.d,['verify-lock']).out));
r=mkrepo();C(r.d,['lock']);const beat=fs.readdirSync(path.join(r.d,'.git','ck-writer')).find(f=>/^beat-/.test(f));
fs.writeFileSync(path.join(r.d,'.git','ck-writer',beat),String(Date.now()-600000));
spawnSync('node',['backend/scripts/writer_lock.js','acquire','INTRUDER','--takeover-stale','--expect-generation','1','--reason','x'],{cwd:r.d,encoding:'utf8'});
t('§097 a writer takeover after the lock (foreign ownership event) is detected',/TAKEOVER by INTRUDER/.test(C(r.d,['verify-lock']).out));
r=mkrepo();t('§097 lock is refused on a dirty tree',(fs.writeFileSync(path.join(r.d,'f.txt'),'y\n'),C(r.d,['lock']).code===4));
/* ── §096 two-run verifier (synthetic bound verdicts) ── */
r=mkrepo();C(r.d,['lock']);const L=JSON.parse(fs.readFileSync(path.join(r.d,'.gate-runs','closure','source-lock.json'),'utf8'));
const run=(id,o)=>{const dd=path.join(r.d,'.gate-runs',id);fs.mkdirSync(dd,{recursive:true});fs.writeFileSync(path.join(dd,'verdict.json'),JSON.stringify({status:'GREEN',source:{head:L.commit,tree:L.tree},phases_expected:2,phases_recorded:2,tests_passed:10,...o}));};
run('R1',{});run('R2',{});run('R3',{status:'RED'});run('R4',{tests_passed:9});run('R5',{source:{head:'0'.repeat(40),tree:L.tree}});run('R6',{phases_recorded:1});
t('§096 PC: two distinct GREEN runs of the locked candidate with equal totals pass',C(r.d,['verify-096','R1','R2']).code===0);
t('§096 the same run twice is refused',C(r.d,['verify-096','R1','R1']).code===1);
t('§096 a RED run is refused (no rerun-into-green)',C(r.d,['verify-096','R1','R3']).code===1);
t('§096 differing counted totals are refused',C(r.d,['verify-096','R1','R4']).code===1);
t('§096 a run of another source is refused',C(r.d,['verify-096','R1','R5']).code===1);
t('§096 an incomplete phase set is refused',C(r.d,['verify-096','R1','R6']).code===1);
/* ── §098 identity ── */
r=mkrepo();const idf=path.join(r.d,'..',path.basename(r.d)+'-identity.json');fs.writeFileSync(idf,C(r.d,['manifest']).out);tmp.push(idf);
t('§098 PC: a specimen verifies against its own identity manifest',C(r.d,['verify-098',idf]).code===0);
const bad=JSON.parse(fs.readFileSync(idf,'utf8'));bad.commit='1'.repeat(40);fs.writeFileSync(idf,JSON.stringify(bad));
t('§098 an identity manifest naming another commit is refused',C(r.d,['verify-098',idf]).code===1);
r=mkrepo();fs.writeFileSync(path.join(r.d,'leak.js'),"require('"+'<builder-workspace>/'+"restore/cyberkidz/x')\n");G(r.d,['add','leak.js']);G(r.d,['commit','-qm','leak'],{CK_WRITER_TOKEN:r.tok});
const id2=path.join(os.tmpdir(),'ck-id2-'+process.pid+'.json');fs.writeFileSync(id2,C(r.d,['manifest']).out);tmp.push(id2);
t('§098 a tracked reference to an old workspace path is refused',/old workspace path/.test(C(r.d,['verify-098',id2]).out));
tmp.forEach(x=>{try{fs.rmSync(x,{recursive:true,force:true});}catch(e){}});
R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));const pass=R.filter(x=>x[1]).length;
console.log(`\nCLOSURE SPECS: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);process.exit(pass===R.length?0:1);
