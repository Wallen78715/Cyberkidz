/* §059 SOAK — bounded synthetic cycling. No child data. Watches for leaks and drift.
   REPAIR (repairs 1–5): the gate used to boot a server first, so the server this suite spawned died on
   EADDRINUSE and every RSS/FD sample read a dead pid (-1): the leak assertions passed with nothing measured.
   Now the suite refuses to run on an occupied port, proves the measured pid owns the :8787 listening socket
   at start, at end and after the restart, and treats any missing/-1 sample as UNKNOWN — a failure. */
const fs=require('fs'),path=require('path'),os=require('os'),{spawn}=require('child_process');
const B='http://localhost:8787';
const call=async(m,p,b,tok,h)=>{try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(tok?{Authorization:'Bearer '+tok}:{}),...(h||{})},body:b?JSON.stringify(b):undefined});
  let j=null;try{j=await r.json();}catch(e){}return{s:r.status,j};}catch(e){return{s:0,j:null};}};
const nap=ms=>new Promise(r=>setTimeout(r,ms));
/* identity: the inode of the LISTEN socket on the port (/proc/net/tcp{6}) must be among the pid's open fds */
function listenInode(port){const hx=port.toString(16).toUpperCase().padStart(4,'0');
  for(const f of['/proc/net/tcp6','/proc/net/tcp']){let txt='';try{txt=fs.readFileSync(f,'utf8');}catch(e){continue;}
    for(const l of txt.split('\n').slice(1)){const c=l.trim().split(/\s+/);if(c.length>9&&c[1].split(':')[1]===hx&&c[3]==='0A')return c[9];}}return null;}
function ownsListener(pid,port){const ino=listenInode(port);if(!ino)return false;let fds=[];try{fds=fs.readdirSync('/proc/'+pid+'/fd');}catch(e){return false;}
  return fds.some(fd=>{try{return fs.readlinkSync('/proc/'+pid+'/fd/'+fd)==='socket:['+ino+']';}catch(e){return false;}});}
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const DURATION=+process.env.SOAK_MS||70000;
 if((await call('GET','/health')).s!==0){console.error('PREFLIGHT FAILED: port 8787 is already served by another process — a soak here would measure the wrong process');process.exit(3);}
 const srv=spawn('node',['server.js'],{stdio:'ignore'});const srvGone=new Promise(r=>srv.on('exit',r));
 const pid=srv.pid;
 const rss=()=>{try{return Math.round(+fs.readFileSync('/proc/'+pid+'/statm','utf8').split(' ')[1]*4096/1e6);}catch(e){return -1;}};
 const fds=()=>{try{return fs.readdirSync('/proc/'+pid+'/fd').length;}catch(e){return -1;}};
 for(let i=0;i<60;i++){await nap(100);if((await call('GET','/health')).s===200)break;}
 const idStart=srv.exitCode===null&&ownsListener(pid,8787);
 const start=Date.now();const samples=[];let cycles=0,unhandled=0;
 process.on('unhandledRejection',()=>unhandled++);
 while(Date.now()-start<DURATION){
   const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j?.token;
   const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j?.token;
   await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'0000'});      // PIN failure
   await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'guided_practice',activityId:'SOAK-'+cycles},A);
   await call('POST','/api/mission/step',{missionId:'M-PHISH-1',answer:'report'},A);
   await call('GET','/api/license/C-ALEX',null,P);
   await call('POST','/api/gamestop/start',{wrapSeconds:5},A);
   await call('POST','/api/privacy/export',{},P);
   await call('GET','/ready'); await call('GET','/health');
   await call('POST','/api/auth/logout',null,A);
   if(cycles%5===4){ try{require('child_process').execFileSync('bash',['scripts/backup.sh'],{stdio:'pipe'});}catch(e){} }
   cycles++;
   samples.push({t:Math.round((Date.now()-start)/1000),rss:rss(),fds:fds(),
     mig:fs.readdirSync('data').filter(f=>f.startsWith('.mig-')).length});
   await nap(900); /* stay inside the real rate window */
 }
 const idEnd=srv.exitCode===null&&ownsListener(pid,8787);
 const measured=samples.length>0&&samples.every(s=>s.rss>0&&s.fds>0), valid=idStart&&idEnd&&measured;
 srv.kill('SIGTERM'); await srvGone;
 const first=samples[0],last=samples[samples.length-1];
 const rssGrowth=last.rss-first.rss, fdGrowth=last.fds-first.fds;
 console.log('  cycles='+cycles+' duration='+Math.round((Date.now()-start)/1000)+'s');
 console.log('  RSS '+first.rss+'MB -> '+last.rss+'MB (delta '+rssGrowth+'MB) | FDs '+first.fds+' -> '+last.fds+' (delta '+fdGrowth+')');
 t('measured process is the live server owning the :8787 listening socket (pid '+pid+', at start)',idStart);
 t('...and still the same live process at the end of the soak',idEnd);
 t('every sample is a real measurement of that process (no missing or -1 readings)',measured);
 t('soak completed the planned cycles',cycles>=15);
 t('memory did not grow without bound (<60MB over the run)'+(valid?'':' — UNKNOWN: invalid measurement'),valid&&rssGrowth<60);
 t('file descriptors did not leak (<20 growth)'+(valid?'':' — UNKNOWN: invalid measurement'),valid&&fdGrowth<20);
 t('no stray migration staging dirs accumulated',last.mig===0);
 t('no unhandled promise rejections',unhandled===0);
 /* integrity after the run */
 for(let i=0;i<50&&(await call('GET','/health')).s!==0;i++)await nap(100);   /* port must be free before the restart */
 const srv2=spawn('node',['server.js'],{stdio:'ignore'});
 for(let i=0;i<60;i++){await nap(100);if((await call('GET','/health')).s===200)break;}
 t('post-soak restart: the checked server is the freshly spawned process (identity proven again)',srv2.exitCode===null&&ownsListener(srv2.pid,8787));
 const h=(await call('GET','/health')).j, rdy=(await call('GET','/ready')).j;
 t('ledger chain intact after soak',h&&h.ledger&&h.ledger.ok===true);
 t('readiness honest after soak',rdy&&rdy.readiness.SERVICE_READY===true);
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j?.token;
 const lic=(await call('GET','/api/license/C-ALEX',null,P)).j;
 t('licence still bounded by the low-trust ceiling after '+cycles+' cycles (CK-D15 holds under soak)',lic.skills['Privacy']<=60);
 t('no state drift: derived licence still folds from ledger',lic.derivedFrom==='ledger fold');
 srv2.kill('SIGTERM');
 /* §011: runtime evidence → the run's evidence dir (or a private temp dir), never the tracked record */
 const EVD=process.env.CK_EVIDENCE_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'ck-evidence-'));fs.mkdirSync(EVD,{recursive:true});const REC=path.join(EVD,'CK-HARDEN-02-SOAK-RECORD.json');
 console.log('  SOAK RECORD -> '+REC);
 fs.writeFileSync(REC,JSON.stringify({duration_s:Math.round(DURATION/1000),cycles,
   rss_start_mb:first.rss,rss_end_mb:last.rss,rss_delta_mb:rssGrowth,fd_start:first.fds,fd_end:last.fds,fd_delta:fdGrowth,
   staging_dirs_left:last.mig,unhandled_rejections:unhandled,samples:samples.slice(-10),measured_pid:pid,identity_start:idStart,identity_end:idEnd,measurement_valid:valid,
   note:'Bounded synthetic soak on one local machine. No child data. Not a production endurance claim.'},null,1));
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nSOAK: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})().catch(e=>{console.error('SOAK HARNESS ERROR (never swallowed):',e&&e.stack||e);process.exit(3);});  /* the workload's unhandledRejection counter must not hide the suite's own failure */
