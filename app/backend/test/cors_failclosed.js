/* CORS must be fail-closed outside dev: unlisted origins get NO grant, listed ones get an exact echo */
const B='https://localhost:8788';
process.env.NODE_TLS_REJECT_UNAUTHORIZED='0';
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
(async()=>{
 const g=async(origin)=>{const r=await fetch(B+'/health',{headers:origin?{Origin:origin}:{}});return r.headers.get('access-control-allow-origin');};
 t('staging: unlisted origin gets NO CORS grant',(await g('https://evil.example'))===null);
 t('staging: no wildcard anywhere outside dev',(await g('https://evil.example'))!=='*'&&(await g())!=='*');
 t('staging: declared origin is echoed exactly',(await g('https://cyberkidz-staging.local'))==='https://cyberkidz-staging.local');
 const r=await fetch(B+'/health');
 t('staging: HSTS present when actually on TLS',(r.headers.get('strict-transport-security')||'').includes('max-age=31536000'));
 t('staging: security headers present',r.headers.get('x-frame-options')==='DENY');
 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const p=R.filter(x=>x[1]).length;
 console.log(`\nCORS FAIL-CLOSED: ${p}/${R.length} ${p===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(p===R.length?0:1);
})();
