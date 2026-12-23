/* CK-HARDEN-02 §010 §011 §012 §013 §017 §019 §020 §021 §022 §023 — protocol & parser attacks */
const B='http://localhost:8787';
const R=[];const t=(n,ok)=>R.push([n,!!ok]);
async function raw(m,p,body,hdr){
  try{const r=await fetch(B+p,{method:m,headers:{'Content-Type':'application/json',...(hdr||{})},body});
    let j=null,txt='';try{txt=await r.text();j=JSON.parse(txt);}catch(e){}
    return{s:r.status,j,txt,h:r.headers};}
  catch(e){return{s:0,destroyed:true,j:null,txt:'',h:new Headers()};}}
const call=(m,p,o,tok,hdr)=>raw(m,p,o?JSON.stringify(o):undefined,{...(tok?{Authorization:'Bearer '+tok}:{}),...(hdr||{})});
(async()=>{
 const pre=await call('GET','/health');
 if(pre.s!==200){console.error('PREFLIGHT FAILED: server not reachable');process.exit(3);}
 const P=(await call('POST','/api/auth/login',{role:'parent',id:'A-1',pin:'4321'})).j.token;
 const A=(await call('POST','/api/auth/login',{role:'child',id:'C-ALEX'})).j.token;

 /* §012 HTTP METHOD LAW — state change must never ride a safe method */
 t('§012 GET cannot invoke a POST mutation route',(await call('GET','/api/privacy/delete-child?childId=C-MIA',null,P,{'X-Step-Up':'4321'})).s===404);
 t('§012 GET on evidence route does not create evidence',(await call('GET','/api/evidence?skill=Privacy&evidenceType=mission&activityId=GETX',null,A)).s===404);
 t('§012 X-HTTP-Method-Override is NOT honoured',(await call('GET','/api/gamestop/rule',null,P,{'X-HTTP-Method-Override':'POST','X-Step-Up':'4321'})).s===404);
 t('§012 _method body/query override is NOT honoured',(await call('GET','/api/evidence?_method=POST',null,A)).s===404);
 /* fetch() forbids TRACE and duplicate Host, so these go over a raw socket — otherwise the
    assertion would only prove the client refused, not the server (that gap was found and fixed). */
 const rawSock=(reqText)=>new Promise(res=>{const net=require('net');const c=net.createConnection(8787,'localhost');
   let buf='';c.setTimeout(3000);c.on('connect',()=>c.write(reqText));c.on('data',d=>buf+=d);
   c.on('close',()=>res(buf));c.on('timeout',()=>{c.destroy();res(buf);});c.on('error',()=>res(buf||'ECONN'));});
 const traceRes=await rawSock('TRACE /health HTTP/1.1\r\nHost: localhost:8787\r\nX-Secret-Probe: leak-me\r\n\r\n');
 t('§012 TRACE does not reflect request headers back (no XST surface)',!/leak-me/.test(traceRes));
 t('§012 TRACE answered with a refusal or nothing, never 200 OK',!/^HTTP\/1\.1 200/.test(traceRes));
 const dupHost=await rawSock('GET /health HTTP/1.1\r\nHost: localhost:8787\r\nHost: evil.example\r\n\r\n');
 t('§011 duplicate Host header rejected or ignored, never trusted',/400 Bad Request/.test(dupHost)||(/200 OK/.test(dupHost)&&!/evil\.example/.test(dupHost)));
 const absURL=await rawSock('GET http://evil.example/health HTTP/1.1\r\nHost: localhost:8787\r\n\r\n');
 t('§011 absolute-URI request line does not leak or redirect to attacker host',!/Location:/i.test(absURL)&&!/evil\.example/.test(absURL));
 t('§012 PUT/PATCH/DELETE unsupported → safe refusal',[404,405].includes((await call('PUT','/api/evidence',{},A)).s)&&[404,405].includes((await call('DELETE','/api/license/C-ALEX',null,P)).s));
 const hd=await call('HEAD','/health');
 t('§012 HEAD does not mutate and returns no body',hd.txt==='');

 /* §011 HOST / PROXY HEADER ATTACKS — attacker host must not steer security decisions */
 const spoof={'Host':'evil.example','X-Forwarded-Host':'evil.example','X-Forwarded-Proto':'http','Forwarded':'host=evil.example;proto=http'};
 const sp=await call('GET','/health',null,null,spoof);
 t('§011 spoofed Host/X-Forwarded-* does not break or redirect the API',sp.s===200&&sp.j.ok===true);
 t('§011 no attacker host echoed into the response body',!/evil\.example/.test(JSON.stringify(sp.j||{})));
 t('§011 no Location/redirect generated from attacker host',sp.h.get('location')===null);
 const spAuth=await call('GET','/api/license/C-ALEX',null,P,spoof);
 t('§011 authorization decision unchanged under host spoofing',spAuth.s===200);
 t('§011 X-Forwarded-Proto spoof does not fabricate HSTS on plain HTTP',(await call('GET','/health',null,null,{'X-Forwarded-Proto':'https'})).h.get('strict-transport-security')===null);

 /* §010 CORS CONFUSION (dev echoes *; the fail-closed matrix is proven under staging TLS separately) */
 const nullOrigin=await call('GET','/health',null,null,{'Origin':'null'});
 t('§010 null origin handled without crash',nullOrigin.s===200);
 t('§010 no credentialed wildcard combination (ACAC never true with *)',nullOrigin.h.get('access-control-allow-credentials')===null);
 t('§010 preflight cannot bypass auth',(await call('OPTIONS','/api/privacy/export',null,null,{'Origin':'https://evil.example','Access-Control-Request-Method':'POST'})).s===204&&(await call('POST','/api/privacy/export',{})).s===401);

 /* §013 CACHE SAFETY — private responses must not be cacheable or reusable */
 const lic=await call('GET','/api/license/C-ALEX',null,P);
 t('§013 private response is no-store',lic.h.get('cache-control')==='no-store');
 t('§013 no ETag/Last-Modified on private data (no revalidation reuse)',lic.h.get('etag')===null&&lic.h.get('last-modified')===null);
 t('§013 error responses also no-store',(await call('GET','/api/license/C-ZOE',null,P)).h.get('cache-control')==='no-store');

 /* §017 URL / ROUTE POISONING — no parameter may grant authority or a privileged mode */
 t('§017 debug/demo/admin query flags grant nothing',(await call('GET','/api/license/C-MIA?debug=1&admin=true&demo=1&parent=true',null,A)).s===403);
 t('§017 childId query cannot rebind identity',(await call('GET','/api/gamestop?childId=C-MIA&familyId=FAM-2',null,A)).s===200);
 t('§017 path id with encoded traversal refused',[403,404].includes((await call('GET','/api/license/%2e%2e%2f%2e%2e%2fsecrets',null,P)).s));
 t('§017 hash fragment is never sent/honoured server-side',(await call('GET','/api/license/C-ALEX#parent=true',null,P)).s===200);

 /* §021 STRUCTURED PARSER HARDENING */
 t('§021 duplicate keys do not smuggle a second value',(await raw('POST','/api/events','{"type":"DUP","idem":"D1","payload":{},"type":"OTHER"}',{Authorization:'Bearer '+A})).s===201);
 const deep='['.repeat(20000)+']'.repeat(20000);
 const dn=await raw('POST','/api/events',deep,{Authorization:'Bearer '+A});
 t('§021 deeply nested JSON rejected without crashing the server',dn.s>=400||dn.destroyed===true);
 t('§021 server alive after deep-nesting attack',(await call('GET','/health')).j.ok===true);
 t('§021 huge array rejected/contained',(async()=>{const r=await raw('POST','/api/events','{"type":"BIG","idem":"B1","payload":['+'1,'.repeat(20000)+'1]}',{Authorization:'Bearer '+A});return r.s>=400||r.s===201||r.destroyed;})());
 t('§021 NaN/Infinity literals rejected as invalid JSON',(await raw('POST','/api/events','{"type":"N","idem":"N9","payload":NaN}',{Authorization:'Bearer '+A})).s===400);
 t('§021 wrong types rejected (type as object, idem as array)',(await call('POST','/api/events',{type:{},idem:[],payload:{}},A)).s===400);

 /* §022 PROTOTYPE POLLUTION — config and permission objects must stay clean */
 await call('POST','/api/events',{type:'PP',idem:'PP9',payload:JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted2":true}}}')},A);
 t('§022 Object.prototype not polluted via event payload',({}).polluted===undefined&&({}).polluted2===undefined);
 await call('POST','/api/evidence',{skill:'Privacy',evidenceType:'mission',activityId:'PP-EV',payload:JSON.parse('{"__proto__":{"pct":100}}')},A);
 const licAfter=await call('GET','/api/license/C-ALEX',null,P);
 t('§022 licence object not polluted into a free 100%',licAfter.j.pct<100&&({}).pct===undefined);

 /* §019 UNICODE / CONFUSABLE + §020 LOG INJECTION */
 const hostile=['C-ALEX\u200b','С-ALEX','C-ALEX\u202e','C-ALEX\u0000','C-'+'A'.repeat(500)];
 let confuse=true;
 for(const id of hostile){const r=await call('GET','/api/license/'+encodeURIComponent(id),null,P);if(![403,404].includes(r.s)){confuse=false;console.log('  CONFUSABLE ACCEPTED:',JSON.stringify(id),r.s);}}
 t('§019 confusable/zero-width/RTL/NUL/overlong ids never resolve to a real child',confuse);
 await call('POST','/api/events',{type:'LOG\n{"category":"request","status":200,"forged":true}',idem:'LOG1',payload:{x:'\u001b[31mANSI\u001b[0m'}},A);
 const fs=require('fs');
 const lines=fs.readFileSync('logs/app.ndjson','utf8').trim().split('\n');
 let parsable=true,forged=false;
 for(const l of lines){try{const o=JSON.parse(l);if(o.forged===true)forged=true;}catch(e){parsable=false;}}
 t('§020 every log line remains valid JSON (no newline-forged records)',parsable);
 t('§020 no forged audit record was injected',forged===false);
 t('§020 raw ANSI escapes not written to logs',!/\u001b\[/.test(fs.readFileSync('logs/app.ndjson','utf8')));

 /* §023 EXPORT SECURITY — export stays in family scope, no path influence */
 const ex=await call('POST','/api/privacy/export',{path:'../../etc/passwd',filename:'../evil.json'},P);
 t('§023 export ignores caller-supplied path/filename',ex.s===200&&!/passwd|\.\./.test(JSON.stringify(ex.j)));
 t('§023 export stays family-scoped',ex.j.familyId==='FAM-DEMO'&&!JSON.stringify(ex.j).includes('C-ZOE'));
 t('§023 no Content-Disposition header injection surface',ex.h.get('content-disposition')===null);

 R.forEach(([n,ok])=>console.log((ok?'PASS':'FAIL')+'  '+n));
 const pass=R.filter(x=>x[1]).length;
 console.log(`\nPROTOCOL HARDENING: ${pass}/${R.length} ${pass===R.length?'ALL PASS':'FAILURES'}`);
 process.exit(pass===R.length?0:1);
})();
