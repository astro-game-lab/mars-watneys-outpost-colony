// Full authoritative v6 games over the real loopback service. Only the
// test runtime's rate limiter is bypassed for accelerated all-human play;
// independent rate tests retain the real limiter. No new production API.
import {service,source,command,lobby,decision,chooseBot} from "./service.js";
import {instrument} from "./meter.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
import {options} from "../src/profiles.js";
import {mapForV4} from "../src/rules/frontier.js";
import {replay,project} from "../src/rules/engine.js";
import {seeded} from "./scenario.js";
import {advance,emptyTurn} from "../src/schedule.js";
import {mkdtemp,rm,readdir,readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import assert from "node:assert/strict";
const fast="let ds=8431;function det(n){ds=(Math.imul(ds,1664525)+1013904223)>>>0;return Math.floor(ds/4294967296*n); }\n"+source.replace("const limit = (key, max) => {","const limit = (key, max) => { return false;").replace("state: create(assignSeats(room.config))","state: create(assignSeats(room.config,null,det),det)").replace("step(record.state, command)","step(record.state, command,det)");
assert.notEqual(fast,source);
const path=await mkdtemp(join(tmpdir(),"discovery-live-"));
let reads=0,writes=0,requests=0,peak=0,bytes=0,latencies=[],games=0,commands=0,profiles=0;
const srv=await service(instrument(fast),path,(op,action,stats,ms,n)=>{
 requests++;peak=Math.max(peak,ms);bytes=Math.max(bytes,n);latencies.push(ms);
 for(const group of Object.values(stats??{}))for(const [,r,w] of Object.values(group)){reads+=r;writes+=w;}
});
const completed=[];
async function sourceDigest(){
 const dirs=["src","server"],list=[];
 async function collect(dir){for(const item of await readdir(dir,{withFileTypes:true})){const path=join(dir,item.name);if(item.isDirectory())await collect(path);else if(item.name.endsWith(".js"))list.push(path);}}
 for(const dir of dirs)await collect(dir);
 // UI files aren't part of the authoritative engine. Hash runtime's exact
 // Worker/module list and relevant test helpers, not interactive QA scripts.
 const files=list.filter(p=>p.startsWith("server/")||p.startsWith("src/rules/")||!["src/view.js","src/map.js","src/camera.js","src/mission.js","src/discovery-panels.js","src/discovery-art.js","src/discovery-render.js","src/art.js"].includes(p));
 files.push("scripts/runtime.js","test/discovery-live.js","test/service.js","test/meter.js","test/scenario.js");
 const hash=createHash("sha256");for(const path of files.sort())hash.update(path+"\0").update(await readFile(path));
 return hash.digest("hex");
}
const frozen=await sourceDigest();console.log("Source SHA256",frozen);

function privacy(x){
 const v=x.view;if(!v)return;
 assert.ok(!v.discovery?.privateFog&&!v.discovery?.mintNumbers&&!v.layout);
 for(const k of ["scenario","effects","draws","progressStock","progressFlow","fog","rewardCards","initial","log","stationBag","starts","prosperityFlow","pools"])assert.ok(!(k in v),k);
 for(const p of v.players)if(p.id!==x.seat)assert.ok(!p.cards&&!p.hand);
 for(const site of Object.values(v.discovery?.sites??{}))if(site.kind==="pirate-outpost")assert.ok(!Object.hasOwn(site,"number"));
 for(const [i,p] of (v.progress??[]).entries())if(i!==x.seat)assert.ok(!p.hand);
 if(v.survey&&v.prosperityPhase?.actor!==x.seat&&v.phase==="prosperity")assert.deepEqual(v.actions,[]);
 if(v.effect&&v.effect.actor!==x.seat)assert.ok(!v.effect.targets&&!v.effect.reward&&!v.effect.destination);
 if(v.progressChoice&&v.progressChoice.actor!==x.seat)assert.ok(!v.progressChoice.targets&&!v.progressChoice.reveal);
}
try{
 for(const spec of discoveryScenarios)for(const seats of [3,4,5,6].filter(n=>spec.seats.includes(n)))for(const mode of options(spec.gameType,seats,spec.id)){
  const index=profiles++;
  if(process.env.SHARD&&index%Number(process.env.SHARDS??4)!==Number(process.env.SHARD))continue;
  if(process.env.PROFILE&&process.env.PROFILE!==spec.id+":"+seats+":"+mode)continue;
  // Separate independent browser-like guest sessions and per-page proofs.
  const cs=Array.from({length:seats},()=>srv.guest()),config={seats,bots:[],fair:true,mode,private:index%2===0,gameType:spec.gameType,scenarioId:spec.id,mapRevision:spec.mapRevision,rulesetVersion:1};
  const id=await lobby(cs,config);
  let x=await cs[0]("poll",{id}),memory=emptyTurn(),lastActive=x.view.active,rng=seeded(70+index),interruptions=0,checked=false,heartbeat=performance.now();
  assert.equal(x.view.version,6);
  while(!x.closed&&x.view?.phase!=="finished"&&x.revision<12000){
   if(performance.now()-heartbeat>5000){await Promise.all(cs.map(async c=>privacy(await c("poll",{id}))));heartbeat=performance.now();}
   const actor=decision(x.view);if(actor!==x.seat)x=await cs[actor]("poll",{id});
   if(x.view.active!==lastActive){memory=emptyTurn();lastActive=x.view.active;}
   privacy(x);const c=cs[actor],view=x.view;
   const action=chooseBot(view,actor,"Medium",memory,()=>rng(100000)/100000);
   const req={id,command:command(x,action)};
   if(!checked&&(view.phase==="movement"&&view.discovery.movement?.selected||view.phase==="discoveryPirate"||view.phase==="progress"||view.phase==="prosperity")){
     checked=true;interruptions++;
     const other=(actor+1)%seats,peer=await cs[other]("poll",{id});privacy(peer);
     assert.deepEqual(peer.view.actions,[]);
     await cs[other]("command",{id,command:{...req.command,actor:other}},422);
     await c("command",{id,command:{...req.command,version:3}},400);
     await srv.restart();
     const restored=await c("poll",{id});assert.deepEqual(restored.view,view);
     x=await c("command",req);const duplicate=await c("command",req);
     assert.equal(duplicate.duplicate,true);assert.equal(duplicate.revision,x.revision);
     await c("command",{id,command:{...req.command,id:crypto.randomUUID()}},409);
   }else x=await c("command",req);
   memory=advance(memory,action);
   if(x.revision%60===0&&!x.closed){
     for(const c of cs){const y=await c("poll",{id});privacy(y);}
   }
  }
  assert.equal(x.view.phase,"finished");privacy(x);
  // Preserve SQLite files until all complete records are independently replayed.
  completed.push({id,revision:x.revision,winner:x.view.winner,profile:x.view.config.profileId});
  games++;commands+=x.revision;
  console.log(spec.id,seats,mode,"finished",x.revision,"winner",x.view.winner,"private interruption checks",interruptions);
 }
}finally{await srv.close();}
async function* walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())yield* walk(p);else if(e.name.endsWith(".sqlite"))yield p;}}
try{
 let exact=0;
 for await(const p of walk(path)){
  const db=new DatabaseSync(p,{readOnly:true});
  try{
   if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='snapshot'").get())continue;
   const row=db.prepare("SELECT data FROM snapshot").get();if(!row)continue;
   const {state,schema}=JSON.parse(row.data);if(schema!==6||state.phase!=="finished")continue;
   const log=db.prepare("SELECT entry FROM events").all().map(r=>JSON.parse(r.entry)).sort((a,b)=>a.command.revision-b.command.revision);
   assert.equal(log.length,state.revision);const reconstructed=replay({...state,log},mapForV4);
   assert.deepEqual({...reconstructed,log:[]},state);
   assert.ok(completed.some(r=>r.revision===state.revision&&r.winner===state.winner&&r.profile===state.config.profileId));
   exact++;
  }finally{db.close();}
 }
 assert.equal(exact,games);assert.equal(await sourceDigest(),frozen,"Authoritative source changed during qualification");
 latencies.sort((a,b)=>a-b);
 console.log("PASS",games,"Worker games",commands,"exact SQLite commands",{requests,reads,writes,maxPayload:bytes,p95:latencies[Math.floor(latencies.length*.95)],peak});
}finally{await rm(path,{recursive:true,force:true});}
