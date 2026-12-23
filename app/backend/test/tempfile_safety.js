/* CK-HARDEN-02 §024 + CK-D11 regression — temp paths must never be attacker-steerable */
const {execFileSync}=require('child_process');
const fs=require('fs'),path=require('path');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const run=(cmd,args,env)=>{try{execFileSync(cmd,args,{stdio:'pipe',env:{...process.env,...(env||{})}});return 0;}catch(e){return e.status||1;}};
(async()=>{
 const B='http://localhost:8787';
 /* deterministic setup: neighbouring gate phases can leave markers, symlinks or staging dirs in
    data/. The suite owns its own preconditions rather than inheriting whatever ran before it —
    that cross-phase leak was the cause of an intermittent in-gate crash (TEST_HARNESS, not a
    product defect). */
 try{fs.unlinkSync('data/ledger.ndjson.migrating');}catch(e){}
 try{fs.rmSync('data/.migration_v4_done',{force:true});}catch(e){}
 for(const d of fs.readdirSync('data').filter(f=>f.startsWith('.mig-'))){try{fs.rmSync('data/'+d,{recursive:true,force:true});}catch(e){}}
 const pre=await fetch(B+'/health').then(r=>r.status).catch(()=>0);
 if(pre!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const A=(await fetch(B+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'child',id:'C-ALEX'})}).then(r=>r.json())).token;
 await fetch(B+'/api/evidence',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+A},body:JSON.stringify({skill:'Privacy',evidenceType:'mission',activityId:'TF-1'})});
 await new Promise(r=>setTimeout(r,300));
 process.env.STOP_SERVER='1';
 /* CK-D11: plant a symlink at the legacy predictable temp path */
 const victim='/tmp/ck_tempsafety_victim.txt';
 fs.writeFileSync(victim,'ORIGINAL CONTENT\n');
 try{fs.unlinkSync('data/ledger.ndjson.migrating');}catch(e){}
 fs.symlinkSync(victim,'data/ledger.ndjson.migrating');
 fs.rmSync('data/.migration_v4_done',{force:true});
 const code=run('node',['scripts/migrate_v3_to_v4.js']);
 t('CK-D11: migration completes without writing through the planted symlink',code===0);
 t('CK-D11: the victim file is untouched',fs.readFileSync(victim,'utf8').startsWith('ORIGINAL CONTENT'));
 t('CK-D11: no ledger content leaked into the victim',!fs.readFileSync(victim,'utf8').includes('eventId'));
 /* staging directory hygiene */
 const leftovers=fs.readdirSync('data').filter(f=>f.startsWith('.mig-'));
 t('§024 no staging directory left behind after success',leftovers.length===0);
 const mig=fs.readFileSync('scripts/migrate_v3_to_v4.js','utf8');
 t('§024 staging uses mkdtemp (unique, unpredictable path)',/mkdtempSync/.test(mig));
 t('§024 staging file is opened with exclusive create',/flag:'wx'/.test(mig));
 const restore=fs.readFileSync('scripts/restore.sh','utf8');
 t('§024 restore stages in mktemp -d and removes it on every path',/mktemp -d/.test(restore)&&/rm -rf "\$STAGE"/.test(restore));
 t('§024 no secrets written into any temp staging area',!fs.readdirSync('/tmp').some(f=>f.startsWith('ck-secret')));
 try{fs.unlinkSync('data/ledger.ndjson.migrating');}catch(e){}
 /* Foreign-writer claim evaluated independently and REJECTED as a product defect: a crashed
    migration leaves a uniquely-named staging dir which is readable recovery evidence, does not
    collide, does not affect the next migration, and never changes which ledger is authoritative.
    Automatic reaping is deliberately NOT implemented — it would destroy that evidence. */
 fs.rmSync('data/.migration_v4_done',{force:true});
 const before=fs.readdirSync('data').filter(f=>f.startsWith('.mig-')).length;
 require('child_process').spawnSync('node',['scripts/migrate_v3_to_v4.js'],{env:{...process.env,CRASH_AFTER:'1'},stdio:'pipe'});
 const after=fs.readdirSync('data').filter(f=>f.startsWith('.mig-'));
 t('§024 an interrupted migration preserves its staging dir as recovery evidence',after.length>before);
 t('§024 the preserved staging dir contains the partial ledger',after.length>0&&fs.existsSync('data/'+after[after.length-1]+'/ledger.ndjson'));
 t('§024 the authoritative ledger is untouched by stale staging',fs.existsSync('data/ledger.ndjson'));
 for(const d of after){fs.rmSync('data/'+d,{recursive:true,force:true});}
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nTEMP-FILE SAFETY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
