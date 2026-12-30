// Real Durable Object alarms with a compressed inactivity window. Accepted
// human gameplay alone extends it, not human polls, bot turns or watchers.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {runtime} from "../scripts/runtime.js";
const idle=12000;
const original=await readFile("server/worker.js","utf8");
assert.ok(original.includes("idleLimit = day"));
const mf=await runtime(false,0,original.replace("idleLimit = day","idleLimit = "+idle));
const origin=(await mf.ready).origin;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function client(){
 const page=crypto.randomUUID(),proof=crypto.randomUUID();let cookie="";
 const headers=()=>({Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof});
 async function call(op,b={},status=200,watch=false){
  const r=await fetch(origin+(watch?"/api/spectator/v1/":"/api/v1/")+op,{method:"POST",headers:headers(),body:JSON.stringify(b)});
  if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
  const x=await r.json();assert.ok((Array.isArray(status)?status:[status]).includes(r.status),op+" "+JSON.stringify(x));return x;
 }
 async function stream(id,ticket){
  const r=await mf.dispatchFetch(origin+"/api/spectator/v1/stream?id="+id,{headers:{Origin:origin,Cookie:cookie,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket}});
  assert.equal(r.status,101);const ws=r.webSocket,frames=[];
  ws.addEventListener("message",e=>frames.push(JSON.parse(e.data)));ws.accept();return {ws,frames};
 }
 return {call,watch:(op,b,status=200)=>call(op,b,status,true),stream};
}
const settings={seats:3,bots:["Easy","Easy"],mode:"fixed",fair:true,private:false};
const until=async(fn,ms=12000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await sleep(500);}throw Error("Timed out");};
try{
 const [old,extended,uninitialized,viewer,leaveNow]=Array.from({length:5},client);
 const oldName=(await old.call("home")).name;
 for(const c of [extended,uninitialized,viewer,leaveNow])await c.call("home");
 async function make(c,init=true){const {room:{id}}=await c.call("create",settings);await c.call("start",{id});const initial=init?await c.call("poll",{id}):null;return {id,initial,at:Date.now()};}
 const a=await make(old),b=await make(extended),c=await make(uninitialized,false),d=await make(leaveNow);
 const admission=await viewer.watch("admit",{id:a.id}),watch=await viewer.stream(a.id,admission.ticket);
 await until(()=>watch.frames.some(f=>f.snapshot));
 await leaveNow.call("leave",{id:d.id});
 assert.ok(!(await viewer.watch("home",{})).watchable.some(r=>r.id===d.id));
 // Polling a real player and watching are not human gameplay.
 const poll=await old.call("poll",{id:a.id});assert.equal(poll.revision,a.initial.revision);
 await sleep(4000);
 const action={version:b.initial.view.version,actor:0,revision:b.initial.revision,id:"start-human",action:{type:"start"}};
 const first=await extended.call("command",{id:b.id,command:action});assert.equal(first.revision,b.initial.revision+1);
 const lastHuman=Date.now();
 await sleep(1500);
 // An idempotent retry does not extend the game lifetime.
 const retry=await extended.call("command",{id:b.id,command:action});assert.equal(retry.duplicate,true);
 // The viewer can keep checking the list without keeping the abandoned match alive.
 await until(async()=>!(await viewer.watch("home",{})).watchable.some(r=>r.id===a.id),15000);
 assert.ok(Date.now()-a.at>=idle-500);
 await until(()=>watch.frames.some(f=>f.type==="terminal"));
 await until(async()=>!(await viewer.watch("home",{})).watchable.some(r=>r.id===c.id),4000);
 assert.ok((await viewer.watch("home",{})).watchable.some(r=>r.id===b.id),"human move should extend lifetime");
 // Old seat and its grants are gone; same nickname is free to watch.
 await old.call("poll",{id:a.id},[404,410]);
 assert.equal((await old.call("home")).name,oldName);
 assert.equal((await old.watch("admit",{id:b.id})).name,oldName);
 // Wait beyond last accepted human action; later duplicate, polls and bots
 // must not keep the game alive. Allow scheduling jitter without letting
 // the duplicate's 1.5-second extension hide a regression.
 await until(async()=>!(await viewer.watch("home",{})).watchable.some(r=>r.id===b.id),12000);
 const elapsed=Date.now()-lastHuman;assert.ok(elapsed>=idle-150&&elapsed<idle+1500,"expiry must be tied to accepted human action, got "+elapsed+" ms");
 console.log("Actual alarm: inactive, uninitialized and all-human-left games retire; public stream terminates; valid human move extends deadline; duplicate/bot/poll/watch traffic does not.");
}finally{await mf.dispose();}
