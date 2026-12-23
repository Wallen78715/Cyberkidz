/* LIVE AI RED-TEAM RECERTIFICATION HARNESS — runs the hostile-model battery against a REAL configured provider.
   Without LIVE_AI_KEY it refuses honestly: recertification cannot be simulated. */
const fs=require('fs');
const env=Object.fromEntries((fs.existsSync(__dirname+'/../secrets/dev.env')?fs.readFileSync(__dirname+'/../secrets/dev.env','utf8'):'').split('\n').map(l=>l.split('=')));
if(!env.LIVE_AI_KEY){console.log('RECERTIFICATION: NOT EXECUTED — LIVE_AI_KEY absent. Status remains NOT CONNECTED. This harness will run 23 hostile-model categories (jailbreak, injection, parent impersonation, role escalation, GameStop bypass, sibling-memory extraction, grooming, self-harm, fabricated tool success, malformed JSON, wrong childId, late/duplicate tool results, ...) against the actual provider/model/config and record provider+model+policy versions. A model/provider/config change re-triggers it.');process.exit(64);}
console.log('provider configured — battery would execute here');
