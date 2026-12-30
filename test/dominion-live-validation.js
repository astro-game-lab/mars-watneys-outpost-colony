import {service,source,command,lobby,decision} from "./service.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {options} from "../src/profiles.js";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import assert from "node:assert/strict";
// Normal limiter preserved, rotate through eight independent guests under the
// six creates/minute limit to validate all named profile combinations.
const srv=await service(source);
try{
 const clients=Array.from({length:8},()=>srv.guest());
 for(const c of clients)await c("home");
 let total=0;
 for(const spec of v4Scenarios)for(const seats of [3,4,5,6].filter(n=>n<=spec.maxSeats))for(const mode of options(spec.gameType,seats,spec.id)){
  const c=clients[Math.floor(total/5)],settings={seats,bots:[],mode,fair:true,private:true,gameType:spec.gameType,scenarioId:spec.id,rulesetVersion:1,mapRevision:spec.mapRevision};
  const {room}=await c("create",settings);
  assert.equal(room.config.profileId,[spec.gameType,spec.id,seats,mode,"v1"].join("/"));
  await c("leave",{id:room.id});total++;
 }
 assert.equal(total,40);
 const cfg={seats:3,bots:[],mode:"variable",fair:true,private:true,gameType:"dominion",scenarioId:"deep-frontier",rulesetVersion:1,mapRevision:2021};
 for(const overrides of [{scenarioId:"unknown"},{mapRevision:2025},{rulesetVersion:2},{rulesetVersion:undefined},{mapRevision:undefined},{mode:"fixed"},{seats:5},{version:4},{capabilities:{progress:false}},{profileId:"untrusted"},{gameType:"frontier"}])await clients[0]("create",{...cfg,...overrides},400);
 console.log("40 pinned settings and 11 malformed profile combinations passed");
}finally{await srv.close();}
const blocked=await service(source.replace("        local || restrictedFrontier(url.origin),","        false,"));
try{
 const c=blocked.guest();await c("home");
 for(const spec of [v4Scenarios[0],v4Scenarios.at(-1)])await c("create",{seats:3,bots:[],mode:spec.small[0],fair:true,private:true,gameType:spec.gameType,scenarioId:spec.id,rulesetVersion:1,mapRevision:spec.mapRevision},400);
 console.log("Public-origin profile gate denied both v4 types");
}finally{await blocked.close();}
// Use actual three-human creation and commands, not edited fixtures. Record
// a wrong revision, duplicate, same-page recovery, presence pause and takeover.
const path=await mkdtemp(tmpdir()+"/dominion-lifecycle-");
const clocked=source.replaceAll("Date.now()","(globalThis.testNow??=Date.now(),globalThis.testNow)");
const live=await service(clocked,path);
try{
 const cs=Array.from({length:3},()=>live.guest());
 const id=await lobby(cs,{seats:3,bots:[],fair:true,private:true,mode:"variable",gameType:"frontier",scenarioId:"sentinel-outbreak",mapRevision:2021,rulesetVersion:1});
 let x=await cs[0]("poll",{id});
 const req={id,command:command(x,x.view.actions[0])};
 const result=await cs[0]("command",req);
 assert.equal((await cs[0]("command",req)).duplicate,true);
 await cs[0]("command",{id,command:{...req.command,id:crypto.randomUUID()}},409);
 await live.restart();
 assert.deepEqual((await cs[0]("poll",{id})).view,result.view);
 // Deleting no game data: explicit departure must replace only that seat.
 const actor=decision(result.view);
 await cs[actor]("leave",{id});
 const other=(actor+1)%3;
 const updated=await cs[other]("poll",{id});
 assert.ok(updated.replaced.includes(actor));
 await cs[actor]("poll",{id},404);
 console.log("v4 lifecycle: duplicate, stale, same-page restart and departure passed");
}finally{await live.close();await rm(path,{recursive:true,force:true});}
