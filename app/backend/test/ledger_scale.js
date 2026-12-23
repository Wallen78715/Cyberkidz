/* §058 LEDGER SCALE — synthetic only, no child data. Purpose: find pathological behaviour. */
const fs=require('fs'),path=require('path'),crypto=require('crypto'),os=require('os'),{execFileSync,spawnSync}=require('child_process');
const ms=f=>{const a=process.hrtime.bigint();const r=f();return[Number(process.hrtime.bigint()-a)/1e6,r];};
const gen=(n)=>{let prev='GENESIS';const out=[];
  for(let i=0;i<n;i++){
    const ev={eventId:'E-'+i,schemaVersion:'v4',ts:Date.now(),env:'dev',familyId:'FAM-DEMO',source:'api',prev,
      type:i===0?'LEDGER_GENESIS':'EVIDENCE',actor:i===0?'system':'C-ALEX',role:i===0?'system':'child',
      subject:i===0?null:'C-ALEX',correlationId:'scale',idem:'I-'+i,
      payload:i===0?{env:'dev',product:'CYBERKIDZ'}:{skill:'Privacy',evidenceType:'guided_practice',activityId:'S-'+i}};
    const h={...ev};delete h.hash;
    ev.hash=crypto.createHash('sha256').update(prev+JSON.stringify(h)).digest('hex').slice(0,16);
    prev=ev.hash;out.push(JSON.stringify(ev));}
  return out.join('\n')+'\n';};
console.log('ENV node='+process.version+' os='+os.type()+' '+os.release()+' cpus='+os.cpus().length+' ram='+Math.round(os.totalmem()/1e9)+'GB');
const rows=[];
for(const n of [1000,5000,20000]){
  const [genMs,body]=ms(()=>gen(n));
  fs.writeFileSync('data/ledger.ndjson',body);
  const size=fs.statSync('data/ledger.ndjson').size;
  const [verifyMs,vr]=ms(()=>spawnSync('node',['scripts/verify_ledger.js','data/ledger.ndjson'],{encoding:'utf8'}));
  const chainOK=vr.status===0;
  const t0=Date.now();
  const srv=spawnSync('node',['-e',`
    const {spawn}=require('child_process');const s=spawn('node',['server.js'],{stdio:'ignore'});
    const t=Date.now();
    const poll=()=>fetch('http://localhost:8787/health').then(r=>r.json()).then(j=>{console.log(Date.now()-t);s.kill();process.exit(0);}).catch(()=>setTimeout(poll,50));
    setTimeout(poll,50);setTimeout(()=>{s.kill();console.log(-1);process.exit(0);},20000);`],{encoding:'utf8',timeout:25000});
  const bootMs=parseInt((srv.stdout||'-1').trim())||-1;
  const [backupMs,bk]=ms(()=>{try{return execFileSync('bash',['scripts/backup.sh'],{encoding:'utf8'}).trim();}catch(e){return null;}});
  const [restoreMs]=ms(()=>{try{execFileSync('bash',['scripts/restore.sh',bk],{stdio:'pipe'});}catch(e){}});
  const mem=Math.round(process.memoryUsage().rss/1e6);
  rows.push({entries:n,file_kb:Math.round(size/1024),gen_ms:Math.round(genMs),verify_ms:Math.round(verifyMs),
    chain_ok:chainOK,boot_to_health_ms:bootMs,backup_ms:Math.round(backupMs),restore_ms:Math.round(restoreMs),harness_rss_mb:mem});
  console.log(JSON.stringify(rows[rows.length-1]));
}
/* pathology check: verification and boot must scale roughly linearly, not quadratically */
const r1=rows[0],r3=rows[2];
const factor=r3.entries/r1.entries;
const vRatio=r3.verify_ms/Math.max(1,r1.verify_ms), bRatio=r3.boot_to_health_ms/Math.max(1,r1.boot_to_health_ms);
console.log(`SCALE FACTOR x${factor} -> verify x${vRatio.toFixed(2)} boot x${bRatio.toFixed(2)}`);
const ok=vRatio < factor*3 && bRatio < factor*3 && rows.every(r=>r.chain_ok&&r.boot_to_health_ms>0);
console.log(ok?'\nLEDGER SCALE: no pathological (super-linear x3) degradation observed':'\nLEDGER SCALE: PATHOLOGY OBSERVED');
/* §011: verification never writes the tracked record. Runtime evidence goes to the run's evidence dir
   (CK_EVIDENCE_DIR, set by the gate) or a private temp dir; the tracked record changes only by explicit promotion. */
const EVD=process.env.CK_EVIDENCE_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'ck-evidence-'));fs.mkdirSync(EVD,{recursive:true});const REC=path.join(EVD,'CK-HARDEN-02-SCALE-RECORD.json');
console.log('SCALE RECORD -> '+REC);
fs.writeFileSync(REC,JSON.stringify({environment:{node:process.version,os:os.type()+' '+os.release(),cpus:os.cpus().length,ram_gb:Math.round(os.totalmem()/1e9)},
 note:'Synthetic ledgers, single local machine. NOT a production-scale claim; the objective is detecting pathological behaviour.',
 measurements:rows,scale_factor:factor,verify_ratio:+vRatio.toFixed(2),boot_ratio:+bRatio.toFixed(2),verdict:ok?'NO_PATHOLOGY_OBSERVED':'PATHOLOGY'},null,1));
process.exit(ok?0:1);
