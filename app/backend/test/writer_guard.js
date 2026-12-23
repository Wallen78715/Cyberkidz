/* S-WRITER — writer ownership under attack (F4 + F8 + W-2, INC-2026-09-21). Every scenario runs in a
   throwaway git repository: the tool resolves the lease of the repository it runs in, so this suite can
   never touch the real release lease — and the last assertion proves it did not. Elapsed time is
   simulated by writing an old heartbeat (a pause), never by sleeping. */
'use strict';
const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto'),{spawn,spawnSync,execFileSync}=require('child_process');
const TOOL=path.join(__dirname,'..','scripts','writer_lock.js'), REAL=path.join(__dirname,'..','..');
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
const h=b=>crypto.createHash('sha256').update(b).digest('hex');
function realSnapshot(){ let c;try{c=execFileSync('git',['rev-parse','--path-format=absolute','--git-common-dir'],{cwd:REAL,stdio:'pipe'}).toString().trim();}catch(e){return 'NO-REPO';}
  const d=path.join(c,'ck-writer'), lg=path.join(REAL,'.release-writer.lock');
  let s;try{s=fs.readdirSync(d).sort().map(x=>{const p=path.join(d,x),st=fs.lstatSync(p);return x+':'+(st.isFile()?h(fs.readFileSync(p)):'dir');}).join('|');}catch(e){s='ABSENT';}
  return s+'#legacy='+(fs.existsSync(lg)?h(fs.readFileSync(lg)):'ABSENT'); }
const before=realSnapshot();
const tmp=[];
function mkrepo(){const d=fs.mkdtempSync(path.join(os.tmpdir(),'ck-wg-'));tmp.push(d);const g=a=>execFileSync('git',a,{cwd:d,stdio:'pipe'});
  g(['init','-q','-b','main']);fs.writeFileSync(path.join(d,'f.txt'),'x\n');g(['add','f.txt']);g(['-c','user.name=t','-c','user.email=t@x','commit','-qm','init']);return d;}
const env=e=>({...process.env,CK_WRITER_TOKEN:'',...(e||{})});
const W=(repo,a,e)=>{const r=spawnSync('node',[TOOL,...a],{cwd:repo,env:env(e),encoding:'utf8'});return{code:r.status,out:(r.stdout||'')+(r.stderr||'')};};
const G=(repo,a,e)=>spawnSync('git',['-c','user.name=t','-c','user.email=t@x',...a],{cwd:repo,env:env(e),encoding:'utf8'});
const tokenOf=o=>((/^TOKEN=([0-9a-f]{64})$/m.exec(o||''))||[])[1];
const LD=repo=>path.join(repo,'.git','ck-writer');
const J=repo=>{try{return fs.readFileSync(path.join(LD(repo),'journal.ndjson'),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);}catch(e){return[];}};
const count=(repo,ev)=>J(repo).filter(e=>e.event===ev).length;
const pause=(repo,n,ms)=>fs.writeFileSync(path.join(LD(repo),'beat-'+n),String(Date.now()-ms));
const headOf=repo=>G(repo,['rev-parse','HEAD']).stdout.trim();
const stateOf=repo=>W(repo,['status']).out;
const race=(repo,n)=>Promise.all(Array.from({length:n},(_,i)=>new Promise(res=>{const p=spawn('node',[TOOL,'acquire','RACER-'+i],{cwd:repo,env:env()});
  let o='';p.stdout.on('data',d=>o+=d);p.stderr.on('data',d=>o+=d);p.on('close',c=>res({c,o}));})));
(async()=>{
 /* ── F4: isolation ───────────────────────────────────────────────────────────── */
 const a=mkrepo();
 t('F4: the tool resolves the lease of the repository it runs in (throwaway repo), never the release repository',
   W(a,['dir']).out.trim()===path.join(fs.realpathSync(a),'.git','ck-writer'));
 /* ── acquisition, labels vs tokens ───────────────────────────────────────────── */
 let r=W(a,['acquire','WRITER-A']); const TA=tokenOf(r.out);
 t('acquire from FREE creates generation 1 and hands out its token once; only the hash is stored',
   r.code===0&&!!TA&&/"generation":1/.test(r.out)&&!fs.readFileSync(path.join(LD(a),'gen-1.json'),'utf8').includes(TA));
 r=W(a,['acquire','WRITER-B']);
 t('a second writer is refused while the lease is live, and the attempt is journaled',r.code===3&&/E-WRITER-COLLISION/.test(r.out)&&count(a,'ACQUIRE_REFUSED_LIVE')===1);
 t('a label is a claim, not ownership: the owner\'s own name without its token is refused',W(a,['acquire','WRITER-A']).code===3);
 t('the owner refreshes with its token',/LOCK_REFRESHED/.test(W(a,['refresh'],{CK_WRITER_TOKEN:TA}).out));
 /* ── release: owner only (W-2) ───────────────────────────────────────────────── */
 r=W(a,['release','WRITER-B']);
 t('non-owner release of a LIVE lease is refused and recorded',r.code===3&&count(a,'FOREIGN_RELEASE_REFUSED')===1&&/LOCK_STATE=LIVE/.test(stateOf(a)));
 pause(a,1,10*60*1000);
 r=W(a,['release','WRITER-B']);
 t('W-2: non-owner release of a STALE lease is refused and recorded — the lease survives',r.code===3&&count(a,'FOREIGN_RELEASE_REFUSED')===2&&/LOCK_STATE=STALE GENERATION=1/.test(stateOf(a)));
 r=W(a,['acquire','WRITER-B']);
 t('W-2: after the refused release a plain acquire is still refused — no silent path to ownership',r.code===5&&/E-LOCK-STALE/.test(r.out));
 /* ── F8: interruption between turns; the owner returns in a NEW process ─────── */
 r=W(a,['refresh'],{CK_WRITER_TOKEN:TA});
 t('F8: the owner resumes after a pause from a new process with its token; the resume and gap are journaled',
   r.code===0&&/LOCK_RESUMED/.test(r.out)&&J(a).some(e=>e.event==='RESUME'&&e.gap_ms>=600000));
 r=W(a,['release'],{CK_WRITER_TOKEN:TA});
 t('the owner releases its own lease',r.code===0&&fs.existsSync(path.join(LD(a),'released-1.json'))&&count(a,'RELEASE')===1);
 r=W(a,['refresh'],{CK_WRITER_TOKEN:TA});
 t('replay: a released generation cannot be resumed with its old token',r.code===7&&/E-LEASE-RELEASED/.test(r.out));
 /* ── simultaneous acquisition ────────────────────────────────────────────────── */
 const winners=[];let rounds=0,exact=true;
 for(let k=0;k<3;k++){ if(k>0){const last=winners[winners.length-1];W(a,['release'],{CK_WRITER_TOKEN:(last&&tokenOf(last.o))||''});}
   const res=await race(a,8); rounds++; const w=res.filter(x=>x.c===0); if(w.length!==1||res.some(x=>x.c!==0&&x.c!==3))exact=false; if(w[0])winners.push(w[0]); }
 const gensNow=fs.readdirSync(LD(a)).filter(f=>/^gen-\d+\.json$/.test(f)).length;
 t('simultaneous acquisition: in each of 3 rounds exactly one of 8 concurrent writers wins; one generation per round',exact&&rounds===3&&gensNow===4);
 const lastW=winners[winners.length-1], TW=(lastW&&tokenOf(lastW.o))||'';   /* guarded: a mutant must produce counted FAILs, never a crash */
 /* ── expired lease: explicit, evidenced takeover only ───────────────────────── */
 pause(a,4,10*60*1000);
 r=W(a,['acquire','WRITER-C','--takeover-stale']);
 t('a blind takeover (not naming the displaced generation) is refused and journaled',r.code===5&&count(a,'TAKEOVER_REFUSED')===1);
 t('a takeover naming the wrong generation is refused (compare-and-swap on the generation)',W(a,['acquire','WRITER-C','--takeover-stale','--expect-generation','3','--reason','x']).code===5);
 r=W(a,['acquire','WRITER-C','--takeover-stale','--expect-generation','4','--reason','owner absent 10 min']); const TC=tokenOf(r.out);
 const tk=J(a).find(e=>e.event==='TAKEOVER');
 t('an expired lease is taken over only explicitly: new generation, displaced owner, gap and reason journaled',
   r.code===0&&!!TC&&!!tk&&tk.generation===5&&tk.of===4&&/RACER-/.test(tk.displaced_label)&&tk.gap_ms>=600000&&tk.reason==='owner absent 10 min');
 /* ── old owner returning after takeover; replayed and forged tokens ─────────── */
 r=W(a,['refresh'],{CK_WRITER_TOKEN:TW});
 t('the displaced owner returning after its pause is told who took over — the takeover is not invisible',
   r.code===7&&/E-LEASE-LOST/.test(r.out)&&/WRITER-C/.test(r.out)&&count(a,'LEASE_LOST_NOTICE')===1);
 r=W(a,['release'],{CK_WRITER_TOKEN:TW});
 t('a replayed superseded token cannot release the new owner',r.code===3&&!fs.existsSync(path.join(LD(a),'released-5.json'))&&/GENERATION=5/.test(stateOf(a)));
 t('a forged token is refused',W(a,['refresh'],{CK_WRITER_TOKEN:'f'.repeat(64)}).code===3);
 /* ── ref movement only while ownership is held (reference-transaction guard) ── */
 const b=mkrepo(); r=W(b,['acquire','OWNER']); const TB=tokenOf(r.out);
 r=W(b,['install-guard'],{CK_WRITER_TOKEN:TB});
 t('the guard installs as a pinned reference-transaction hook',r.code===0&&/GUARD=ACTIVE/.test(stateOf(b)));
 const h0=headOf(b); fs.writeFileSync(path.join(b,'f.txt'),'y\n');
 let g=G(b,['commit','-qam','no lease']);
 t('branch movement WITHOUT a lease is refused: commit blocked, branch unchanged, refusal journaled',g.status!==0&&headOf(b)===h0&&count(b,'REF_MOVE_REFUSED')>=1);
 g=G(b,['commit','-qam','with lease'],{CK_WRITER_TOKEN:TB}); const h1=headOf(b);
 t('branch movement WITH the current, fresh lease succeeds and is journaled with its generation',g.status===0&&h1!==h0&&J(b).some(e=>e.event==='REF_MOVE'&&e.generation===1));
 t('the incident\'s move — reset without a lease — is refused',G(b,['reset','-q','--soft',h0]).status!==0&&headOf(b)===h1);
 t('plumbing update-ref and tag creation without a lease are refused',G(b,['update-ref','refs/heads/main',h0]).status!==0&&G(b,['tag','x']).status!==0&&headOf(b)===h1);
 pause(b,1,10*60*1000);
 t('a STALE owner cannot move refs until it resumes explicitly (the pause becomes journaled)',
   G(b,['reset','-q','--soft',h0],{CK_WRITER_TOKEN:TB}).status!==0&&headOf(b)===h1&&W(b,['refresh'],{CK_WRITER_TOKEN:TB}).code===0);
 pause(b,1,10*60*1000); r=W(b,['acquire','NEW','--takeover-stale','--expect-generation','1','--reason','t']); const TN=tokenOf(r.out);
 t('branch movement after lease loss is refused',G(b,['reset','-q','--soft',h0],{CK_WRITER_TOKEN:TB}).status!==0&&headOf(b)===h1);
 t('the new owner can move refs',G(b,['reset','-q','--soft',h0],{CK_WRITER_TOKEN:TN}).status===0&&headOf(b)===h0);
 /* ── lock deletion and tampering fail closed ─────────────────────────────────── */
 fs.unlinkSync(path.join(LD(b),'gen-2.json'));
 t('deleting the current lease record (the F4 act) is detected: TAMPERED, acquisition refused',W(b,['acquire','X']).code===4&&/LOCK_STATE=TAMPERED/.test(stateOf(b)));
 t('...and every ref movement is refused while TAMPERED',G(b,['commit','--allow-empty','-qm','x'],{CK_WRITER_TOKEN:TN}).status!==0&&headOf(b)===h0);
 const c=mkrepo(); W(c,['acquire','Z']); fs.rmSync(LD(c),{recursive:true});
 t('deleting the whole lease directory is detected via the generation recorded in git config',W(c,['acquire','Y']).code===4);
 const d=mkrepo(); fs.symlinkSync(fs.mkdtempSync(path.join(os.tmpdir(),'ck-wg-target-')),LD(d));
 t('a symlinked lease directory is refused',W(d,['acquire','S']).code===4);
 /* ── migration: a legacy lock is retired only explicitly and on the record ──── */
 const e=mkrepo(); fs.writeFileSync(path.join(e,'.release-writer.lock'),JSON.stringify({SESSION_ID:'OLD-WRITER',LAST_HEARTBEAT:Date.now()}));
 t('a legacy lock blocks acquisition until retired',W(e,['acquire','N']).code===6);
 t('a LIVE legacy lock cannot be retired without naming its session',W(e,['retire-legacy','--reason','m']).code===3);
 r=W(e,['retire-legacy','--reason','migration','--legacy-session','OLD-WRITER']);
 t('retiring records the full legacy record in the journal; acquisition then works',r.code===0&&J(e).some(x=>x.event==='LEGACY_RETIRED'&&x.legacy.includes('OLD-WRITER'))&&W(e,['acquire','N']).code===0);
 /* ── the real lease ──────────────────────────────────────────────────────────── */
 t('the genuine release lease of this repository is byte-for-byte untouched by this suite',realSnapshot()===before);
 tmp.forEach(x=>{try{fs.rmSync(x,{recursive:true,force:true});}catch(err){}});
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nWRITER GUARD: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
