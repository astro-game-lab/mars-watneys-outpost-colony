import assert from "node:assert/strict";
import {runtime} from "../scripts/runtime.js";
import {decision} from "../src/schedule.js";
const mf=await runtime(false),origin=(await mf.ready).origin;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function guest(saved=""){
 let cookie=saved;
 const page=crypto.randomUUID(),proof=crypto.randomUUID();
 const headers=()=>({Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof});
 async function call(op,b={},status=200,watch=false){
   const r=await fetch(origin+(watch?"/api/spectator/v1/":"/api/v1/")+op,{method:"POST",headers:headers(),body:JSON.stringify(b)});
   if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
   const x=await r.json();assert.equal(r.status,status,op+" "+JSON.stringify(x));return x;
 }
 async function stream(id,ticket){
   const r=await mf.dispatchFetch(origin+"/api/spectator/v1/stream?id="+id,{headers:{Origin:origin,Cookie:cookie,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket}});
   assert.equal(r.status,101);const ws=r.webSocket;let view,seq=0;
   ws.addEventListener("message",e=>{const f=JSON.parse(e.data);if(f.type!=="snapshot")return;
     if(f.baseSeq!==undefined){assert.equal(f.baseSeq,seq);view={...view,...f.snapshot.view};for(const k of f.removed??[])delete view[k];}
     else view=f.snapshot.view;seq=f.seq;
   });ws.accept();return {ws,get view(){return view;}};
 }
 return {call,watch:(op,b,status)=>call(op,b,status,true),stream,newPage:()=>guest(cookie)};
}
async function until(fn,ms=25000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await sleep(100);}throw Error("Timed out");}
const settings={seats:3,bots:["Easy","Easy"],mode:"fixed",fair:true,private:false};
try{
 const host=guest(),viewer=guest(),other=guest();
 const owner=(await host.call("home")).name,watcher=(await viewer.call("home")).name;
 await other.call("home");
 const {room:{id}}=await host.call("create",settings);await host.call("start",{id});
 const initial=await host.call("poll",{id});const ticket=(await viewer.watch("admit",{id})).ticket;
 const stream=await viewer.stream(id,ticket);await until(()=>stream.view);
 const v=await host.call("command",{id,command:{id:"start",actor:0,revision:initial.revision,version:initial.view.version,action:{type:"start"}}});
 // No player polls, commands, or heartbeats here. Real Durable Object alarms
 // must process both bot opening rolls and eventually wait on a human choice.
 await until(()=>stream.view?.revision>=v.revision+2);
 await until(()=>decision(stream.view)===0);
 const still=stream.view.revision;await sleep(2300);assert.equal(stream.view.revision,still);
 assert.ok(stream.view.players.every(p=>!Object.hasOwn(p,"hand")));
 console.log("Unfocused player: autonomous bot decisions delivered; stopped at human decision.");
 // Simulate browser disappearance with the same cookie but a different page
 // nonce. The observer may not join until explicitly relinquishing its seat.
 const stale=guest(),remaining=guest();const name=(await stale.call("home")).name;await remaining.call("home");
 const {room:{id:old}}=await stale.call("create",{...settings,bots:["Easy"]});
 await remaining.call("join",{id:old});await remaining.call("ready",{id:old,ready:true});await stale.call("start",{id:old});
 await stale.call("poll",{id:old});const fresh=stale.newPage();
 assert.equal((await fresh.call("home")).name,name);
 assert.equal((await fresh.watch("admit",{id},409)).error,"Leave your player game before watching");
 await fresh.call("release-player-session",{id},400);
 // Another guest cannot release stale's membership with a forged name or ID.
 await other.call("release-player-session",{name,id:old},400);
 await other.call("release-player-session");
 await fresh.watch("admit",{id},409);
 assert.equal((await fresh.call("release-player-session")).left,true);
 assert.equal((await fresh.call("home")).name,name);
 await stale.call("poll",{id:old},404);
 const remainingView=await remaining.call("poll",{id:old});
 assert.equal(remainingView.seat,1);assert.ok(remainingView.replaced.includes(0));
 const replacement=await fresh.watch("admit",{id});assert.equal(replacement.name,name);
 const rejoined=await fresh.stream(id,replacement.ticket);await until(()=>rejoined.view);
 assert.equal((await host.call("home")).name,owner);assert.equal((await viewer.call("home")).name,watcher);
 await fresh.watch("release-player-session",{},404);
 rejoined.ws.close();stream.ws.close();await host.call("leave",{id});await remaining.call("leave",{id:old});
 console.log("Explicit same-identity seat release, foreign identity denial, retained nickname, remaining player and observer admission passed.");
}finally{await mf.dispose();}
