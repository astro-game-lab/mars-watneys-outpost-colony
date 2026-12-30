// End-to-end terminal delivery using a legal pre-victory game position,
// captured from a complete deterministic game, not a mutated score.
import assert from "node:assert/strict";
import {runtime} from "../scripts/runtime.js";
import {readFile} from "node:fs/promises";
import {finish} from "./scenario.js";
let before,action;
finish(3,"fixed",(s,a)=>{before=structuredClone(s);action=structuredClone(a);});
assert.equal(before.active,0);
before.log=[];
const source=(await readFile("server/worker.js","utf8")).replace("state: create(assignSeats(room.config))","state: "+JSON.stringify(before));
const mf=await runtime(false,0,source),origin=(await mf.ready).origin;
function guest(){let cookie="";const page=crypto.randomUUID(),proof=crypto.randomUUID();
 return {async post(op,b={},watch=false){const r=await fetch(origin+(watch?"/api/spectator/v1/":"/api/v1/")+op,{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof},body:JSON.stringify(b)});if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];const x=await r.json();assert.equal(r.status,200,JSON.stringify(x));return x;},
 async stream(id,ticket){const r=await mf.dispatchFetch(origin+"/api/spectator/v1/stream?id="+id,{headers:{Origin:origin,Cookie:cookie,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket}});assert.equal(r.status,101);return r.webSocket;}};
}
try{
 const host=guest(),viewer=guest();await host.post("home");await viewer.post("home");
 const {room:{id}}=await host.post("create",{seats:3,bots:["Easy","Easy"],mode:"fixed",fair:true,private:false});
 await host.post("start",{id});const initial=await host.post("poll",{id});
 const {ticket}=await viewer.post("admit",{id},true),ws=await viewer.stream(id,ticket);let latest=null,seq=0,final=false;
 ws.addEventListener("message",e=>{const f=JSON.parse(e.data);if(f.type!=="snapshot")return;
 if(f.baseSeq!==undefined){assert.equal(f.baseSeq,seq);latest={...latest,...f.snapshot.view};for(const k of f.removed??[])delete latest[k];}else latest=f.snapshot.view;
 seq=f.seq;if(f.snapshot.closed==="finished"){final=true;assert.equal(latest.phase,"finished");assert.equal(latest.winner,0);}});
 ws.accept();const wait=ms=>new Promise(r=>setTimeout(r,ms));for(let i=0;i<100&&!latest;i++)await wait(40);
 assert.ok(latest);const out=await host.post("command",{id,command:{id:"terminal",version:initial.view.version,actor:initial.seat,revision:initial.revision,action}});
 assert.equal(out.view.phase,"finished");for(let i=0;i<100&&!final;i++)await wait(40);assert.ok(final,"final result missing");
 const h=await viewer.post("home",{},true);assert.ok(!h.watchable.some(g=>g.id===id));
 console.log("Normal terminal snapshot delivered before close; completed match not discoverable.");
}finally{await mf.dispose();}
