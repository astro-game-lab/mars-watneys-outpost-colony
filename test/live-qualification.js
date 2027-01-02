import {service,source,command,lobby,config} from "./service.js";
import {instrument} from "./meter.js";
import {scenarios,options} from "../src/profiles.js";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {mkdtemp,rm} from "node:fs/promises";
import assert from "node:assert/strict";
import {setTimeout as sleep} from "node:timers/promises";
const counts={};
function observe(op,action,stats,elapsed,bytes){
 const key=action??op;
 const m=counts[key]??={requests:0,ms:0,bytes:0,read:0,written:0};
 m.requests++;m.ms+=elapsed;m.bytes+=bytes;
 for(const group of Object.values(stats??{}))for(const [,r,w] of Object.values(group)){m.read+=r;m.written+=w;}
}
async function run(script,fn){
 const path=await mkdtemp(join(tmpdir(),"colony-local-"));
 const srv=await service(instrument(script),path,observe);
 try{await fn(srv);}finally{await srv.close();await rm(path,{recursive:true,force:true});}
}
const frozen=source.replaceAll("Date.now()","2000000000000");
await run(frozen,async srv=>{
 const c=srv.guest();await c("home");
 const poll=()=>c("poll",{id:"missing"},0);
 const burst=await Promise.all(Array.from({length:155},poll));
 assert.equal(burst.filter(x=>x.status===404).length,149);
 assert.equal(burst.filter(x=>x.status===429).length,6);
 console.log("Concurrent 150-guest threshold passed");
});
await run(frozen,async srv=>{
 const c=srv.guest();await c("home");await c("poll",{id:"absent"},404);
 await srv.restart();
 for(let i=0;i<141;i++)await c("poll",{id:"absent"},404);
 await c("poll",{id:"absent"},429);
 console.log("Restart preserved reserved rate credits and denied excess");
});
await run(frozen,async srv=>{
 const cs=Array.from({length:6},()=>srv.guest());
 for(const c of cs)await c("home");
 for(let j=0;j<99;j++)await Promise.all(cs.map(c=>c("poll",{id:"missing"},404)));
 await cs[0]("poll",{id:"missing"},429);
 console.log("Shared IP 600 threshold passed");
});
await run(source,async srv=>{
 const c=srv.guest();await c("home");
 const cfg=config("great-projects",6);
 await c("create",{...config(null,3),gameType:"ascendancy"},400);
 for(const overrides of [{gameType:"wrong"},{mapRevision:2030},{profileId:"wrong"},{mode:"variable"},
   {scenarioId:"unknown"},{gameType:"base"},{rulesetVersion:2},{seats:7},{version:2},{extra:1}])
   await c("create",{...cfg,...overrides},400);
 for(const gameType of [undefined,"base"]){
   const {room}=await c("create",{...config(null,3),gameType});
   assert.equal(room.config.gameType,undefined);await c("leave",{id:room.id});
 }
 console.log("Malformed/version combinations denied, legacy and explicit Base preserved");
});
await run(source.replace("        local || restrictedFrontier(url.origin),","        false,"),async srv=>{
 const c=srv.guest();await c("home");await c("create",config("great-projects",4),400);
 console.log("Nonloopback creation gate denied Frontier");
});
await run("let mock=Date.now();\n"+source.replaceAll("Date.now()","(mock+=61000)"),async srv=>{
 const c=srv.guest();await c("home");let tested=0;
 for(const scenario of scenarios)for(const seats of [3,4,5,6])for(const mode of options("frontier",seats,scenario.id)){
   const {room}=await c("create",config(scenario.id,seats,mode));
   assert.equal(room.config.profileId,["frontier",scenario.id,seats,mode,"v1"].join("/"));tested++;
 }
 console.log("validated layout tuples",tested);
});
import {fixture} from "./pending-fixtures.js";
await run(fixture,async srv=>{
 const cs=[srv.guest(),srv.guest(),srv.guest()];
 const id=await lobby(cs,config("beyond-the-outpost",3));
 const views=await Promise.all(cs.map(c=>c("poll",{id})));
 assert.equal(views[2].view.actions.length,0);
 const requests=views.slice(0,2).map((x,i)=>({id,command:command(x,{type:"hub",resource:i?"M":"O"})}));
 const replies=await Promise.all(requests.map((r,i)=>cs[i]("command",r,0)));
 const win=replies.findIndex(x=>!x.status);
 assert.ok(win>=0);assert.equal(replies[1-win].status,409);
 await srv.restart();
 const duplicate=await cs[win]("command",requests[win]);
 assert.ok(duplicate.duplicate&&duplicate.revision===1);
 await cs[win]("command",{id,command:{...requests[win].command,action:{type:"hub",resource:"F"}}},409);
 const hidden=await cs[2]("poll",{id});
 assert.equal(hidden.view.players[0].resources,0);assert.equal(hidden.view.players[1].resources,0);
 assert.equal(hidden.view.actions.length,0);assert.ok(!hidden.view.claims);
 const peer=1-win;
 await cs[peer]("command",{id,command:{...requests[peer].command,revision:1}});
 const before=await cs[0]("poll",{id});
 assert.equal(before.view.choicesDue,1);
 await cs[0]("leave",{id});await srv.restart();
 let after=await cs[2]("poll",{id});
 if(after.view.phase==="hub"){
   assert.equal(after.revision,2);
   await sleep(1050);after=await cs[2]("poll",{id});
 }
 assert.equal(after.view.phase,"action");assert.equal(after.view.players[0].resources,2);
 assert.equal(after.view.players[1].resources,1);
 assert.equal(after.view.revision,3);
 assert.ok(after.replaced.includes(0));
 await cs[0]("poll",{id},404);
 for(const c of cs.slice(1))await c("leave",{id});
 await srv.restart();await cs[2]("poll",{id},404);
 console.log("Hub contention, receipt restart, hidden partial choice, pending takeover and deletion passed");
});
for(const scenario of ["into-the-unknown","lost-expedition","great-projects","science-exchange","pirate-territory","territories"]){
 await run(fixture,async srv=>{
   const cs=[srv.guest(),srv.guest(),srv.guest()];
   const id=await lobby(cs,config(scenario,3));
   let x=await cs[0]("poll",{id});
   if(scenario==="territories")x=await cs[0]("command",{id,command:command(x,{type:"offer",give:{M:1},want:{O:1}})});
   if(scenario==="into-the-unknown"){
     const fog=new Set(x.view.tiles.filter(t=>t.resource==="unknown").map(t=>t.id));
     assert.ok(fog.size>0);
     const {geometry}=await import("../src/rules/frontier.js"),g=geometry(x.view);
     const action=x.view.actions.find(a=>a.type==="rover"&&g.edges[a.edge].tiles.some(t=>fog.has(t)));
     assert.ok(action);
     const request={id,command:command(x,action)};
     const result=await cs[0]("command",request);
     assert.ok(result.view.tiles.filter(t=>t.resource==="unknown").length<fog.size);
     const retry=await cs[0]("command",request);assert.ok(retry.duplicate&&retry.revision===1);
     x=result;
   }
   const old=x.view;
   await srv.restart();
   const restored=await cs[0]("poll",{id});
   assert.ok(JSON.stringify(restored.view)===JSON.stringify(old),"restore mismatch");
   const actor=scenario==="territories"?1:0;
   await cs[actor]("leave",{id});
   if(scenario==="territories"||scenario==="into-the-unknown")await sleep(1050);
   const y=await cs[2]("poll",{id});
   assert.ok(y.replaced.includes(actor));assert.equal(y.view.config.assignment.colors[actor],old.config.assignment.colors[actor]);
   if(scenario==="lost-expedition")assert.equal(y.view.stations.length,old.stations.length+1);
   if(scenario==="great-projects")assert.ok(y.view.projects[0].id===2&&y.view.projects[0].level===3);
   if(scenario==="science-exchange")assert.equal(y.view.research.data[0],1);
   if(scenario==="pirate-territory")assert.equal(y.view.players[1].losses,1);
   if(scenario==="territories")assert.ok(y.view.offer.responses[1]);
   if(scenario==="into-the-unknown")assert.ok(y.view.tiles.every((t,i)=>t.resource===old.tiles[i].resource));
   for(const [i,c] of cs.entries())if(i!==actor)await c("leave",{id});
   await srv.restart();await cs[2]("poll",{id},404);
   console.log(scenario,"restart, handoff, privacy and retirement passed");
 });
}
console.log(JSON.stringify(counts));
