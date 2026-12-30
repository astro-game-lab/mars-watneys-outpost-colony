// Non-browser integration against a separate Worker with only Directory + SpectatorHub bindings.
import assert from "node:assert/strict";
import {runtime} from "../scripts/runtime.js";
const mf=await runtime(false,0,undefined,undefined,true),origin=(await mf.ready).origin;
const native=await mf.getWorker("native"),dir=(await mf.getDurableObjectNamespace("Directory","web")).getByName("v1");
const POST=async(op,b={},token="",status=200)=>{
 const body=JSON.stringify(b);const r=await native.fetch("https://tv.example.invalid/api/spectator/v1/"+op,{method:"POST",headers:{"Content-Type":"application/json","Content-Length":String(body.length),...(token?{Authorization:"Bearer "+token}:{})},body});
 const j=await r.json();assert.equal(r.status,status,op+" "+JSON.stringify(j));return j;
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await POST("home",{},"",401);
 const challenge=await POST("auth/device/start",{email:"tester@example.invalid"});
 assert.ok(challenge.device&&challenge.verificationUrl);
 // The approved Access JWT is independently signature/audience/claim tested.
 // Simulate that already-verified server-side result at the trusted DO RPC boundary.
 assert.equal((await dir.device("device/approve",{code:challenge.code,identity:{email:"attacker@example.invalid",expires:Date.now()+3600000}},"test")).status,404);
 assert.ok((await dir.device("device/approve",{code:challenge.code,identity:{email:"tester@example.invalid",expires:Date.now()+3600000}},"test")).approved);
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
 const {room:{id}}=await player("create",{seats:3,bots:["Easy","Easy"],private:true,mode:"fixed",fair:true});
 await player("start",{id});await player("invite-spectator",{id,name:session.name});await player("poll",{id});
 const listed=await POST("home",{},session.access);assert.equal(listed.watchable[0].id,id);
 const ticket=await POST("admit",{id},session.access);
 const response=await native.fetch("https://tv.example.invalid/api/spectator/v1/stream?id="+id,{headers:{Authorization:"Bearer "+session.access,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket.ticket}});
 assert.equal(response.status,101);
 const ws=response.webSocket,frames=[];ws.addEventListener("message",e=>frames.push(JSON.parse(e.data)));ws.accept();
 for(let i=0;i<100&&!frames.some(f=>f.snapshot);i++)await sleep(50);
 assert.ok(frames.some(f=>f.snapshot));
 assert.ok(frames.find(f=>f.snapshot).snapshot.view.players.every(p=>!p.hand&&!p.resources));
 ws.close(1000,"Done");
 const refreshed=await POST("auth/refresh",{refresh:session.refresh});assert.equal(refreshed.name,session.name);
 await POST("home",{},session.access,401);
 await POST("auth/revoke",{},refreshed.access);await POST("home",{},refreshed.access,401);
 console.log("Native Worker: email pairing, scoped token, shared name, private invite, cross-Worker WebSocket, refresh/revoke all passed; production Access approval must be verified on host.");
}finally{await mf.dispose();}
