// Non-browser integration against a separate Worker with only Directory + SpectatorHub bindings.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runtime} from "../scripts/runtime.js";
const {privateKey,publicKey}=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
const jwk={...await crypto.subtle.exportKey("jwk",publicKey),kid:"test"};
// Stub only the external signing-key endpoint, not the verifier or approval RPC.
const auth=readFileSync(new URL("../server/spectator-auth.js",import.meta.url),"utf8")+
  '\nconst fetch=async url=>{if(url!=="https://test.cloudflareaccess.com/cdn-cgi/access/certs")throw Error("Unexpected URL");return Response.json({keys:'+JSON.stringify([jwk])+'});};';
const mf=await runtime(false,0,undefined,undefined,true,auth),origin=(await mf.ready).origin;
const native=await mf.getWorker("native");
const enc=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
async function assertion(email){
 const prefix=enc({alg:"RS256",kid:"test"})+"."+enc({iss:"https://test.cloudflareaccess.com",aud:["test-app"],exp:Math.floor(Date.now()/1000)+3600,email,sub:"test"});
 return prefix+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",privateKey,new TextEncoder().encode(prefix))).toString("base64url");
}
const approve=async(code,headers,status,proof)=>{
 const body=JSON.stringify({code,...(proof?{proof}:{})}),r=await fetch(origin+"/api/spectator/v1/device/approve",{method:"POST",headers:{Origin:origin,"X-Colony":"1","Content-Type":"application/json","Content-Length":String(body.length),...headers},body});
 assert.equal(r.status,status);return r.json();
};
const POST=async(op,b={},token="",status=200)=>{
 const body=JSON.stringify(b);const r=await native.fetch("https://tv.example.invalid/api/spectator/v1/"+op,{method:"POST",headers:{"Content-Type":"application/json","Content-Length":String(body.length),...(token?{Authorization:"Bearer "+token}:{})},body});
 const j=await r.json();assert.equal(r.status,status,op+" "+JSON.stringify(j));return j;
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await POST("home",{},"",401);
 const qr=await POST("auth/device/start",{mode:"qr"});
 const qrLink=new URL(qr.verificationUrlComplete),qrProof=qrLink.searchParams.get("proof");
 assert.match(qrProof,/^[a-f0-9]{64}$/);assert.notEqual(qrProof,qr.device);assert.equal(qrLink.searchParams.get("code"),qr.code);
 assert.ok(!qr.verificationUrlComplete.includes(qr.device));
 const qrPage=await fetch(origin+qrLink.pathname+qrLink.search);assert.equal(qrPage.status,200);
 const pageText=await qrPage.text();assert.ok(pageText.includes(qrProof));assert.ok(pageText.includes("readonly"));assert.equal(qrPage.headers.get("referrer-policy"),"no-referrer");
 const malformed=await fetch(origin+qrLink.pathname+"?code="+qr.code+"&proof="+encodeURIComponent('"><script>bad</script>'));
 assert.ok(!(await malformed.text()).includes('"><script>bad</script>'));
 await approve(qr.code,{"Cf-Access-Jwt-Assertion":await assertion("tester@example.invalid")},404);
 await approve(qr.code,{"Cf-Access-Jwt-Assertion":await assertion("tester@example.invalid")},404,qr.device);
 await approve(qr.code,{"Cf-Access-Jwt-Assertion":await assertion("attacker@example.invalid")},404,qrProof);
 await approve(qr.code,{"Cf-Access-Authenticated-User-Email":"tester@example.invalid"},404,qrProof);
 assert.ok((await approve(qr.code,{"Cf-Access-Jwt-Assertion":await assertion("tester@example.invalid")},200,qrProof)).approved);
 await approve(qr.code,{"Cf-Access-Jwt-Assertion":await assertion("tester@example.invalid")},404,qrProof);
 await sleep(5100);
 await POST("auth/device/status",{code:qr.code,device:qrProof},"",404);
 const qrSession=await POST("auth/device/status",{code:qr.code,device:qr.device});
 assert.equal((await POST("home",{},qrSession.access)).name,qrSession.name);
 await POST("auth/device/status",{code:qr.code,device:qr.device},"",404);
 await POST("auth/revoke",{},qrSession.access);await POST("home",{},qrSession.access,401);

 const challenge=await POST("auth/device/start",{email:"tester@example.invalid"});
 assert.ok(challenge.device&&challenge.verificationUrl);
 const complete=new URL(challenge.verificationUrlComplete);
 assert.equal(complete.origin,new URL(challenge.verificationUrl).origin);
 assert.equal(complete.pathname,new URL(challenge.verificationUrl).pathname);
 assert.deepEqual([...complete.searchParams],[["code",challenge.code]]);
 assert.ok(!challenge.verificationUrlComplete.includes(challenge.device));
 const pageResponse=await fetch(origin+complete.pathname+complete.search);
 assert.equal(pageResponse.status,200);assert.equal(pageResponse.headers.get("cache-control"),"no-store");
 assert.ok((await pageResponse.text()).includes('id="code" value="'+challenge.code+'"'));
 const invalid=await fetch(origin+complete.pathname+"?code="+encodeURIComponent('"><script>bad</script>'));
 assert.ok((await invalid.text()).includes('id="code" value=""'));
 await sleep(5100);
 assert.equal((await POST("auth/device/status",{device:challenge.device,code:challenge.code})).pending,true);
 await approve(challenge.code,{"Cf-Access-Authenticated-User-Email":"tester@example.invalid"},404);
 await approve(challenge.code,{"Cf-Access-Jwt-Assertion":await assertion("attacker@example.invalid")},404);
 assert.ok((await approve(challenge.code,{Cookie:"CF_Authorization="+await assertion("tester@example.invalid")},200)).approved);
 await sleep(5100);
 const session=await POST("auth/device/status",{device:challenge.device,code:challenge.code});
 assert.ok(session.access&&session.refresh&&session.name);
 const home=await POST("home",{},session.access);assert.equal(home.name,session.name);
 await POST("home",{},session.refresh,401);
 const bad=await native.fetch("https://tv.example.invalid/api/v1/command",{method:"POST",body:"{}"});assert.equal(bad.status,404);
 let cookie="";
 const player=async(op,b={})=>{const r=await fetch(origin+"/api/v1/"+op,{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof},body:JSON.stringify(b)});
  if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];const j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j;};
 const page=crypto.randomUUID(),proof=crypto.randomUUID();
 const p=await player("home");assert.notEqual(p.name,session.name);
 const discovery=process.env.DISCOVERY==="1";
 const settings={seats:3,bots:["Easy","Easy"],private:true,mode:discovery?"variable":"fixed",fair:true,...(discovery?{gameType:"discovery",scenarioId:"grand-discovery",mapRevision:2027,rulesetVersion:1}:{})};
 const {room:{id}}=await player("create",settings);
 await player("start",{id});await player("invite-spectator",{id,name:session.name});await player("poll",{id});
 const listed=await POST("home",{},session.access);assert.equal(listed.watchable[0].id,id);
 const ticket=await POST("admit",{id},session.access);
 const response=await native.fetch("https://tv.example.invalid/api/spectator/v1/stream?id="+id,{headers:{Authorization:"Bearer "+session.access,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket.ticket}});
 assert.equal(response.status,101);
 const ws=response.webSocket,frames=[];ws.addEventListener("message",e=>frames.push(JSON.parse(e.data)));ws.accept();
 for(let i=0;i<100&&!frames.some(f=>f.snapshot);i++)await sleep(50);
 assert.ok(frames.some(f=>f.snapshot));
 const view=frames.find(f=>f.snapshot).snapshot.view;
 assert.ok(view.players.every(p=>!p.hand&&!p.resources));
 if(discovery){
   assert.equal(view.version,6);assert.equal(view.config.scenarioId,"grand-discovery");
   assert.equal(view.actions.length,0);
   assert.ok(view.discoveryGeometry.missionControl.tile);assert.ok(view.discoveryGeometry.pirateFrame.length===2);
   assert.deepEqual(Object.keys(view.discovery.missions).sort(),["innovation","liberation","recovery"]);
   assert.ok(!view.discovery.privateFog&&!view.discovery.mintNumbers&&!view.layout);
   assert.ok(view.tiles.some(t=>t.resource==="unknown"));
 }
 ws.close(1000,"Done");
 const refreshed=await POST("auth/refresh",{refresh:session.refresh});assert.equal(refreshed.name,session.name);
 await POST("home",{},session.access,401);
 await POST("auth/revoke",{},refreshed.access);await POST("home",{},refreshed.access,401);
 console.log((discovery?"Discovery v6 ":"")+"Native Worker: email pairing, scoped token, shared name, private invite, cross-Worker WebSocket, refresh/revoke all passed; browser approval endpoint verified with signed test cookie; production Access approval must be verified on host.");
}finally{await mf.dispose();}
