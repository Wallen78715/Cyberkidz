/* §039 + CK-D1 regression — corrupt restore must REFUSE; live data must survive a refused restore */
const {execFileSync,spawn}=require('child_process');
const fs=require('fs'),crypto=require('crypto'),path=require('path');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const sh=(cmd,args)=>{try{execFileSync(cmd,args,{stdio:'pipe'});return 0;}catch(e){return e.status||1;}};
(async()=>{
 /* seed a real ledger through the running server */
 const B='http://localhost:8787';
 const A=(await fetch(B+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'child',id:'C-ALEX'})}).then(r=>r.json())).token;
 await fetch(B+'/api/evidence',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+A},body:JSON.stringify({skill:'Privacy',evidenceType:'mission',activityId:'BI-1'})});
 const BK=execFileSync('bash',['scripts/backup.sh']).toString().trim();
 const SUM=BK.replace(/\.tar\.gz$/,'.sha256');
 fs.copyFileSync(BK,'/tmp/bi_clean.tar.gz');fs.copyFileSync(SUM,'/tmp/bi_clean.sha256');
 const liveBefore=crypto.createHash('sha256').update(fs.readFileSync('data/ledger.ndjson')).digest('hex');
 t('clean restore accepted (control)',sh('bash',['scripts/restore.sh',BK])===0);
 /* attack 1: byte corruption */
 const buf=fs.readFileSync(BK);buf[200]^=0xFF;fs.writeFileSync(BK,buf);
 t('corrupt bytes → RESTORE REFUSED exit 90',sh('bash',['scripts/restore.sh',BK])===90);
 /* attack 2: logical tamper + recomputed outer checksum */
 fs.copyFileSync('/tmp/bi_clean.tar.gz',BK);
 fs.rmSync('/tmp/bi_stage',{recursive:true,force:true});fs.mkdirSync('/tmp/bi_stage',{recursive:true});
 execFileSync('tar',['xzf',BK,'-C','/tmp/bi_stage']);
 const L='/tmp/bi_stage/data/ledger.ndjson';
 const evs=fs.readFileSync(L,'utf8').trim().split('\n').map(JSON.parse);
 for(const e of evs)if(e.type==='EVIDENCE')e.payload.skill='Scam radar';
 fs.writeFileSync(L,evs.map(e=>JSON.stringify(e)).join('\n')+'\n');
 execFileSync('tar',['czf',BK,'-C','/tmp/bi_stage','data']);
 fs.writeFileSync(SUM,execFileSync('sha256sum',[BK]).toString());
 t('logical tamper + recomputed checksum → RESTORE REFUSED exit 92',sh('bash',['scripts/restore.sh',BK])===92);
 const liveAfter=crypto.createHash('sha256').update(fs.readFileSync('data/ledger.ndjson')).digest('hex');
 t('live data untouched by refused restore',liveBefore===liveAfter);
 /* verifier itself */
 t('verify_ledger detects broken chain (exit 82)',sh('node',['scripts/verify_ledger.js',L])===82);
 t('verify_ledger passes on intact chain',sh('node',['scripts/verify_ledger.js','data/ledger.ndjson'])===0);
 fs.copyFileSync('/tmp/bi_clean.tar.gz',BK);fs.copyFileSync('/tmp/bi_clean.sha256',SUM);
 t('clean restore still works after refusals',sh('bash',['scripts/restore.sh',BK])===0);
 t('no secrets in backup evidence',!/SESSION_HMAC_KEY|pinHash/.test(fs.readFileSync(SUM,'utf8')));
 /* CK-D14 — a backup must be bound to its product; validity is not identity */
 const mkForeign=(product,dir)=>{fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir+'/data',{recursive:true});
   let prev='GENESIS';const ev={eventId:'E-F1',schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'F',source:'api',prev,
     type:'LEDGER_GENESIS',actor:'system',role:'system',subject:null,correlationId:'b',idem:'g',payload:{env:'dev',product}};
   const h={...ev};delete h.hash;ev.hash=crypto.createHash('sha256').update(prev+JSON.stringify(h)).digest('hex').slice(0,16);
   fs.writeFileSync(dir+'/data/ledger.ndjson',JSON.stringify(ev)+'\n');
   execFileSync('tar',['czf',BK,'-C',dir,'data']);fs.writeFileSync(SUM,execFileSync('sha256sum',[BK]).toString());};
 mkForeign('HEALTHKIDZ','/tmp/bi_hk');
 t('CK-D14: HealthKidz archive REFUSED (no CyberKidz marker)',sh('bash',['scripts/restore.sh',BK])===94);
 mkForeign('CAPTAIN_MIND','/tmp/bi_cm');
 t('CK-D14: Captain Mind archive REFUSED',sh('bash',['scripts/restore.sh',BK])===94);
 fs.mkdirSync('/tmp/bi_hk/data',{recursive:true});
 fs.writeFileSync('/tmp/bi_hk/data/.ck-product','PRODUCT=HEALTHKIDZ\nSCHEMA=v4\n');
 execFileSync('tar',['czf',BK,'-C','/tmp/bi_hk','data']);fs.writeFileSync(SUM,execFileSync('sha256sum',[BK]).toString());
 t('CK-D14: forged marker naming another product REFUSED',sh('bash',['scripts/restore.sh',BK])===93);
 fs.writeFileSync('/tmp/bi_hk/data/.ck-product','PRODUCT=CYBERKIDZ\nSCHEMA=v4\n');
 execFileSync('tar',['czf',BK,'-C','/tmp/bi_hk','data']);fs.writeFileSync(SUM,execFileSync('sha256sum',[BK]).toString());
 t('CK-D14: CyberKidz marker but foreign ledger genesis REFUSED',sh('bash',['scripts/restore.sh',BK])===93);
 fs.copyFileSync('/tmp/bi_clean.tar.gz',BK);fs.copyFileSync('/tmp/bi_clean.sha256',SUM);
 t('CK-D14: our own fresh backup still restores cleanly',sh('bash',['scripts/restore.sh',BK])===0);
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nBACKUP INTEGRITY: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
