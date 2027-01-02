import assert from "node:assert/strict";
import {runtime} from "../scripts/runtime.js";
const server=await runtime(false);
const origin=(await server.ready).origin;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function client(){
 let cookie="";const nonce=crypto.randomUUID(), proof=crypto.randomUUID();
 const headers=()=>({Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":nonce,"X-Colony-Seat":proof});
 async function post(op,data={},status=200,scope="v1"){
   const path=scope==="v1"?"/api/v1/":"/api/spectator/v1/";
   const res=await fetch(origin+path+op,{method:"POST",headers:headers(),body:JSON.stringify(data)});
   if(res.headers.has("set-cookie"))cookie=res.headers.get("set-cookie").split(";")[0];
   const out=await res.json();assert.equal(res.status,status,op+" "+JSON.stringify(out));return out;
 }
 async function stream(id,ticket,since=0){
   const res=await server.dispatchFetch(origin+"/api/spectator/v1/stream?id="+id+"&since="+since,{headers:{Origin:origin,Cookie:cookie,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket}});
   assert.equal(res.status,101,await (res.status===101?"":res.text()));const ws=res.webSocket;const frames=[];
   ws.addEventListener("message",e=>frames.push(JSON.parse(e.data)));ws.accept();return {ws,frames};
 }
 return {post,stream,watch:(op,data,status)=>post(op,data,status,"watch")};
}
async function until(fn){for(let i=0;i<100;i++){const result=fn();if(result)return result;await sleep(40);}throw Error("Frame timeout");}
try{
 const host=client(),viewer=client(),other=client();
 const hn=await host.post("home"),vn=await viewer.post("home");await other.post("home");
 const {room:{id}}=await host.post("create",{seats:3,bots:["Easy","Easy"],fair:true,mode:"fixed",private:true});
 await host.post("start",{id});
 assert.equal((await viewer.watch("home",{})).watchable.length,0);
 await other.watch("admit",{id},404);
 await host.post("invite-spectator",{id,name:vn.name});
 assert.equal((await viewer.post("home")).watchInvites.length,1);
 const admission=await viewer.watch("admit",{id});
 const {ws,frames}=await viewer.stream(id,admission.ticket);
 // Starting a multiplayer game now initializes Match and arms its
 // timers. The neutral observer can receive revision zero without a
 // player poll, but cannot initialize or mutate private state.
 const frame=await until(()=>frames.find(x=>x.snapshot));
 assert.equal(frame.snapshot.view.revision,0);
 assert.ok(!Object.hasOwn(frame.snapshot,"clock")&&!Object.hasOwn(frame.snapshot.view,"clock"));
 const initial=await host.post("poll",{id});assert.equal(frame.snapshot.view.revision,initial.revision);
 assert.ok(frame.snapshot.view.players.every(p=>!Object.hasOwn(p,"hand")&&!Object.hasOwn(p,"resources")));
 assert.equal(frame.snapshot.view.actions.length,0);
 assert.ok(!Object.hasOwn(frame.snapshot.view,"layout"));
 const roll=initial.view.actions.find(a=>a.type==="roll")??initial.view.actions[0];
 const update=await host.post("command",{id,command:{version:initial.view.version,id:"obs-1",actor:initial.seat,revision:initial.revision,action:roll}});
 await until(()=>frames.some(x=>x.snapshot?.view.revision===update.revision));
 assert.ok(frames.flatMap(x=>x.events??[]).some(x=>x.events.some(e=>e.type==="dice")));
 await viewer.post("command",{id,command:{version:1,actor:0,revision:update.revision,id:"attack",action:{type:"end"}}},404);
 ws.close(1000,"Leave");
 const again=await viewer.watch("admit",{id});const w=await viewer.stream(id,again.ticket,frame.seq);await until(()=>w.frames.some(x=>x.snapshot));w.ws.close(1000,"Leave");
 await host.post("leave",{id});await sleep(100);
 assert.equal((await viewer.watch("home",{})).watchable.length,0);
 console.log("Private invitation, neutral first snapshot, live dice delivery, read-only denial, reconnect and disposal passed.");
} finally {await server.dispose();}
