// Repeatable isolated load test; production rate limits remain intact.
// Discovery observers receive live deltas for the same deterministic Grand Discovery game.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {runtime} from "../scripts/runtime.js";
import {chooseBot} from "../src/bot.js";
import {advance,decision,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
import {createHash} from "node:crypto";
const wait=ms=>new Promise(r=>setTimeout(r,ms)), commands=Number(process.env.COMMANDS??200);
const current=await readFile("server/worker.js","utf8");

function fixture(src){
 return "let seed=83422;function det(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed/4294967296*n); }\n"+src
   .replace("const limit = (key, max) => {","const limit = (key, max) => {return false;")
   .replace("state: create(assignSeats(room.config))","state: create(assignSeats(room.config,null,det),det)")
   .replace("step(record.state, command)","step(record.state, command,det)");
}
function quantile(values,p){const a=values.toSorted((x,y)=>x-y);return Number(a[Math.ceil(a.length*p)-1].toFixed(2));}
async function tier(label,src,n){
 const mf=await runtime(false,0,fixture(src)),origin=(await mf.ready).origin,watchers=[],times=[],log=[];
 let playerErrors=0,latest=0,diceCount=0,observerDice=0,observerReveals=0,reveals=0,lastReveal=null,maxLag=0,ageSamples=[],ongoing=0;
 function client(ip){
   let cookie="";const page=crypto.randomUUID(),proof=crypto.randomUUID();
   const headers=()=>({Origin:origin,Cookie:cookie,"Content-Type":"application/json","X-Colony":"1","X-Colony-Page":page,"X-Colony-Seat":proof,"CF-Connecting-IP":ip});
   return {async post(op,b={},watch=false){const t=performance.now(),r=await fetch(origin+(watch?"/api/spectator/v1/":"/api/v1/")+op,{method:"POST",headers:headers(),body:JSON.stringify(b)});
     if(r.headers.has("set-cookie"))cookie=r.headers.get("set-cookie").split(";")[0];
     const j=await r.json();if(!r.ok){playerErrors++;throw Error(op+":"+r.status+" "+JSON.stringify({error:j.error,revision:j.revision,phase:j.view?.phase,away:j.away}));}if(op==="command")times.push(performance.now()-t);return j;},
     async connect(id,ticket){const r=await mf.dispatchFetch(origin+"/api/spectator/v1/stream?id="+id,{headers:{Origin:origin,Cookie:cookie,Upgrade:"websocket","Sec-WebSocket-Protocol":"colony.v1, ticket."+ticket,"CF-Connecting-IP":ip}});assert.equal(r.status,101);return r.webSocket;}
   };
 }
 try{
   const players=Array.from({length:6},(_,i)=>client("192.0.2."+(i+1)));
   await Promise.all(players.map(p=>p.post("home")));
   const {room:{id}}=await players[0].post("create",{seats:6,bots:[],fair:true,private:false,mode:"variable",gameType:"discovery",scenarioId:"grand-discovery",mapRevision:2027,rulesetVersion:1});
   for(const p of players.slice(1)){await p.post("join",{id});await p.post("ready",{id,ready:true});}
   await players[0].post("start",{id});
   const first=await players[0].post("poll",{id});
   if(n){
     for(let offset=0;offset<n;offset+=10)await Promise.all(Array.from({length:Math.min(10,n-offset)},async(_,i)=>{
       const c=client("198.51.100."+(offset+i+1));await c.post("home");const a=await c.post("admit",{id},true),ws=await c.connect(id,a.ticket);const watcher={ws,seq:0,dice:0,reveals:0,rev:0};
       ws.addEventListener("message",e=>{const f=JSON.parse(e.data);
         if(f.type==="snapshot"){if(f.seq<watcher.seq)throw Error("Out of order");for(const b of f.events??[])if(b.seq>watcher.seq){watcher.dice+=b.events.filter(x=>x.type==="dice").length;watcher.reveals+=b.events.filter(x=>x.type==="discoveryReveal").length;if(b.events.length&&b.at)ageSamples.push(Math.max(0,Date.now()-b.at));}
           if(f.baseSeq!==undefined){assert.equal(f.baseSeq,watcher.seq);watcher.view={...watcher.view,...f.snapshot.view};for(const k of f.removed??[])delete watcher.view[k];}else watcher.view=f.snapshot.view;
           watcher.seq=f.seq;watcher.rev=watcher.view.revision;assert.ok(watcher.view.players.every(x=>!x.hand&&!x.resources));assert.equal(watcher.view.version,6);assert.ok(!watcher.view.discovery.privateFog&&!watcher.view.discovery.mintNumbers);}
       });ws.accept();watchers.push(watcher);
     }));
     for(let i=0;i<100&&watchers.some(w=>!w.seq);i++)await wait(50);
     assert.ok(watchers.every(w=>w.seq>0));
   }
   const rng=seeded(42);let state=first.view,memory=emptyTurn(),seat=first.seat;
   const t=performance.now();
   const interval=Number(process.env.PACE_MS??0);let heartbeat=t;
   for(let c=0;c<commands;c++){
     if(interval){const delay=t+c*interval-performance.now();if(delay>0)await wait(delay);}
     if(performance.now()-heartbeat>5000){await Promise.all(players.map(p=>p.post("poll",{id})));heartbeat=performance.now();}
     const actor=decision(state);
     if(seat!==actor){const next=await players[actor].post("poll",{id});state=next.view;seat=actor;}
     const action=chooseBot(state,actor,"Easy",memory,()=>rng(100000)/100000);
     assert.ok(action);
     const out=await players[actor].post("command",{id,command:{version:state.version,id:"test-"+c,actor,revision:state.revision,action}});
     state=out.view;seat=actor;memory=advance(memory,action);latest=state.revision;
     if(state.lastRoll?.revision===state.revision)diceCount++;
     if(state.discovery.lastReveal?.serial!==lastReveal&&state.discovery.lastReveal){lastReveal=state.discovery.lastReveal.serial;reveals++;}
     log.push(JSON.stringify([actor,action,state.revision,state.dice,state.players.map(p=>p.points)]));
     if(c===Math.floor(commands/2)&&n){ongoing=Math.min(...watchers.map(w=>w.dice));assert.ok(ongoing>0,"no events delivered mid-burst");}
     if(state.phase==="finished")throw Error("Unexpected finish in load fixture");
   }
   const elapsed=performance.now()-t;
   const delivered=performance.now();for(let i=0;i<200&&watchers.some(w=>w.rev<latest);i++)await wait(25);
   maxLag=performance.now()-delivered;
   if(n){assert.ok(watchers.every(w=>w.rev===latest),"latest state missing");observerDice=Math.min(...watchers.map(w=>w.dice));assert.equal(observerDice,diceCount,"lost observer dice");observerReveals=Math.min(...watchers.map(w=>w.reveals));assert.equal(observerReveals,reveals,"lost or duplicated reveal event");}
   assert.ok(reveals>0,"No actual Discovery reveal exercised");
   const result={label,watchers:n,commands,reveals,observerReveals,timingMs:{p50:quantile(times,.5),p95:quantile(times,.95),p99:quantile(times,.99)},commandsPerSec:Number((commands*1000/elapsed).toFixed(2)),playerErrors,diceCount,observerDice,ongoing,observerAgeP95Ms:ageSamples.length?quantile(ageSamples,.95):null,observerAgeMaxMs:ageSamples.length?Math.max(...ageSamples):null,finalDeliveryMs:Math.round(maxLag),fingerprint:createHash("sha256").update(log.join("\n")).digest("hex")};
   console.log(JSON.stringify(result));return result;
 }finally{for(const w of watchers)try{w.ws.close(1000,"Finished");}catch{}await mf.dispose();}
}
const results=[];
for(const [label,source,n] of [["candidate",current,0],["candidate",current,25]]){
 if(process.env.TIER&&process.env.TIER!==label+":"+n)continue;
 results.push(await tier(label,source,n));
}
if(results.length>1)assert.ok(results.every(x=>x.fingerprint===results[0].fingerprint),"gameplay differs");
