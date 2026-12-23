/* CK-D1 — inner integrity verifier: recomputes the ledger hash-chain. Exit 0 = chain intact. */
const fs=require('fs'),crypto=require('crypto');
const L=process.argv[2];
if(!fs.existsSync(L)){console.error('VERIFY: no ledger at '+L);process.exit(80);}
const lines=fs.readFileSync(L,'utf8').trim().split('\n').filter(Boolean);
let prev='GENESIS',n=0;
for(const line of lines){
  let e;try{e=JSON.parse(line);}catch(err){console.error('VERIFY: E-CORRUPT-RECORD at line '+(n+1));process.exit(81);}
  const h={...e};delete h.hash;
  const calc=crypto.createHash('sha256').update(prev+JSON.stringify(h)).digest('hex').slice(0,16);
  if(e.prev!==prev||e.hash!==calc){console.error('VERIFY: E-CHAIN-BROKEN at record '+(n+1)+' ('+(e.eventId||'?')+')');process.exit(82);}
  prev=e.hash;n++;
}
console.log('VERIFY: chain intact \u00b7 '+n+' records');
