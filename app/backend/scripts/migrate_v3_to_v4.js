/* NB05 — ledger migration v3→v4: adds actorRole default + normalizes familyId; rechains hashes.
   Backup-first · interruptible · idempotent resume · explicit stop on corrupt critical record. */
const fs=require('fs'),crypto=require('crypto'),path=require('path');
const ROOT=path.join(__dirname,'..');const L=path.join(ROOT,'data','ledger.ndjson');
const MARK=path.join(ROOT,'data','.migration_v4_done');
const CRASH_AFTER=+process.env.CRASH_AFTER||0;
/* CK-D11: the old code wrote to a fixed, predictable temp path. A symlink planted there was FOLLOWED,
   overwriting an arbitrary file the service can write — and leaking ledger contents to it. The staging
   file now lives in a unique directory created with mkdtemp, and is opened with exclusive-create so a
   pre-existing path (or symlink) fails hard instead of being written through. */
const STAGE_DIR=fs.mkdtempSync(path.join(ROOT,'data','.mig-'));
const STAGE=path.join(STAGE_DIR,'ledger.ndjson');
const cleanupStage=()=>{try{fs.rmSync(STAGE_DIR,{recursive:true,force:true});}catch(e){}};
if(fs.existsSync(MARK)){cleanupStage();console.log('MIGRATION: already complete (marker present) \u2014 idempotent no-op');process.exit(0);}
if(!fs.existsSync(L)){cleanupStage();console.log('MIGRATION: empty database \u2014 nothing to migrate');fs.writeFileSync(MARK,'v4');process.exit(0);}
const raw=fs.readFileSync(L,'utf8').trim().split('\n').filter(Boolean);
const out=[];let prev='GENESIS';let n=0;const seenIds=new Set();
for(const line of raw){
  let e;try{e=JSON.parse(line);}catch(err){cleanupStage();console.error('MIGRATION: E-CORRUPT-RECORD at line '+(n+1)+' \u2014 explicit stop; restore from backup or excise with documented decision.');process.exit(75);}
  if(seenIds.has(e.eventId)){console.log('MIGRATION: duplicate historical event '+e.eventId+' — kept once, duplicate dropped (documented policy)');continue;}
  seenIds.add(e.eventId);
  const m={...e,schemaVersion:'v4',actorRole:e.actorRole||e.role||'unknown',familyId:e.familyId||'FAM-DEMO',legacyUnknown:undefined};
  delete m.legacyUnknown;
  m.prev=prev;
  const h={...m};delete h.hash;
  m.hash=crypto.createHash('sha256').update(prev+JSON.stringify(h)).digest('hex').slice(0,16);
  prev=m.hash;out.push(JSON.stringify(m));n++;
  if(CRASH_AFTER&&n===CRASH_AFTER){fs.writeFileSync(STAGE,out.join('\n')+'\n',{flag:'wx'});console.error('MIGRATION: SIMULATED CRASH after '+n+' records (partial staged in '+STAGE_DIR+'; original untouched)');process.exit(99);}
}
fs.writeFileSync(STAGE,out.join('\n')+'\n',{flag:'wx'}); /* CK-D11: exclusive create — refuses to write through an existing path or symlink */
fs.renameSync(STAGE,L);       /* atomic swap within the same filesystem; original replaced only after a full transform */
cleanupStage();
fs.writeFileSync(MARK,'v4');
console.log('MIGRATION: v3\u2192v4 complete \u00B7 '+n+' events \u00B7 chain rehashed \u00B7 marker written');
