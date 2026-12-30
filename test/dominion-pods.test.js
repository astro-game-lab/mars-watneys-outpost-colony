import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,project,legal,replay} from "../src/rules/engine.js";
import {geometry,mapForV4,placements,settleRegion} from "../src/rules/frontier.js";
import {newSpatial} from "../src/v4-spatial.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {seeded} from "./scenario.js";
const config=(scenarioId,seats=3)=>({gameType:"dominion",scenarioId,seats,mode:"variable",mapRevision:2021,rulesetVersion:1});
const make=(id,seats=3)=>createIsolatedV4(config(id,seats),seeded(53));
const send=(s,action,actor=s.active,source=seeded(17))=>step(s,{id:"c"+s.revision,version:4,revision:s.revision,actor,action},source);
const fund=(s,id,amount)=>move(s.bank,s.players[id].hand,amount,s.config.seats,ledgerFor(s.config));
function capture(s){
 s.phase="action";fund(s,0,{P:3,O:3,M:2});
 const g=geometry(s),p=s.scenario.pods;
 for(const [v,id] of Object.entries(p.unclaimed)){
   for(const e of g.incident[v]){
     const edge=g.edges[e],other=edge.ends.find(w=>w!==v);
     s.buildings[other]={owner:0,kind:"habitat"};
     const a=legal(s,0).find(a=>["road","rover"].includes(a.type)&&a.edge===e);
     if(a)return {a,id,vertex:v,origin:other};
     delete s.buildings[other];
   }
 }
 throw Error("No valid Supply route");
}
const choose=(s,target,actor=s.effect?.actor??s.effects.queue[0].actor)=>send(s,legal(s,actor).find(a=>a.target===target),actor);
function finish(s){
 for(let i=0;s.phase==="effect"&&i<100;i++){
   const actor=s.effects.queue[0].actor,a=legal(s,actor);assert.ok(a.length);
   s=send(s,a.find(x=>x.target==="open")??a[0],actor);
 }
 assert.notEqual(s.phase,"effect");return s;
}
function check(s){
 const p=s.scenario.pods,ids=[...Object.values(p.unclaimed),...p.reserve,...p.removed,...p.spent,...p.secured.flat()];
 assert.equal(ids.length,20);assert.equal(new Set(ids).size,20);
 for(const [k,n] of Object.entries(ledgerFor(s.config).caps))assert.equal(s.bank[k]+s.players.reduce((sum,x)=>sum+x.hand[k],0),n);
}
test("new layout inventories, exact marker counts and private seed separation",()=>{
 for(const id of ["salvage-fields","deep-frontier"])for(const seats of [3,4]){
   const c=config(id,seats);
   for(let seed=0;seed<64;seed++){
     const {graph,assignment,concealed}=newSpatial(c,seed);
     assert.equal(graph.tiles.length,id==="salvage-fields"?56:seats===3?49:63);
     assert.equal(assignment.filter(t=>t.resource==="unknown").length,concealed.terrain.length);
     assert.equal(graph.markers.filter(x=>x.type==="pod").length,id==="salvage-fields"?15:seats===3?17:20);
   }
   const s=make(id,seats);assert.deepEqual(replay(s,mapForV4),s);check(s);
   const v=project(s,0);
   assert.ok(!v.fog&&!v.scenario&&!v.effects&&!v.initial);
   const different=structuredClone(s);different.fog.terrain.reverse();different.scenario.pods.stock=Object.fromEntries(Object.keys(different.scenario.pods.stock).map(k=>[k,"routes"]));
   assert.deepEqual(project(different,0),v);
 }
});
test("Deep Frontier secret preview precedes any terrain discovery, secure is irrevocable",()=>{
 let s=make("deep-frontier");const {a,id,vertex}=capture(s);
 s.scenario.pods.stock[id]="routes";const before=s.tiles.filter(t=>t.resource==="unknown").length;
 s=send(s,a);assert.equal(s.phase,"effect");assert.equal(s.scenario.pods.unclaimed[vertex],undefined);
 assert.equal(project(s,0).effect.reward,"routes");
 assert.equal(project(s,1).effect.reward,undefined);
 assert.equal(project(s,1).effect.targets,undefined);
 assert.equal(s.tiles.filter(t=>t.resource==="unknown").length,before);
 assert.throws(()=>send(s,{type:"end"}));assert.throws(()=>send(s,legal(s,0)[0],1));
 s=choose(s,"secure");
 assert.ok(s.scenario.pods.secured[0].includes(id));assert.equal(s.scenario.pods.spent.includes(id),false);
 s=finish(s);check(s);assert.equal(s.phase,"action");
});
test("Salvage supply rewards complete immediate private choices and child free routes",()=>{
 for(const face of ["one","two","bundle","progress","routes"]){
   let s=make("salvage-fields");const {a,id}=capture(s);
   s.scenario.pods.stock[id]=face;const before=s.progressStock.players[0].privateIds.length+s.progressStock.players[0].awards.length;
   s=send(s,a);s=finish(s);assert.ok(s.scenario.pods.spent.includes(id));check(s);
   if(face==="progress")assert.ok(s.progressStock.players[0].privateIds.length+s.progressStock.players[0].awards.length>before);
   assert.equal(s.scenario.pods.secured[0].length,0);
 }
});
test("retained pod hand protection adds to perimeter; third/fourth points",()=>{
 let s=make("deep-frontier");s.phase="roll";
 const p=s.scenario.pods,ids=Object.values(p.unclaimed).slice(0,4);
 for(const [v,id] of Object.entries(p.unclaimed))if(ids.includes(id))delete p.unclaimed[v];
 p.secured[0].push(...ids);
 s.buildings[geometry(s).initial[0]]={owner:0,kind:"base",perimeter:true};
 fund(s,0,{M:7,F:4});let dice=[0,5,3];s=send(s,{type:"roll"},0,()=>dice.shift());
 assert.equal(s.phase,"action");assert.equal(s.players[0].points,4);
 fund(s,0,{M:1});s.phase="roll";dice=[0,5,3];s=send(s,{type:"roll"},0,()=>dice.shift());
 assert.equal(s.phase,"discard");assert.equal(s.owed[0],6);check(s);
});
test("second secured Supply Pod reserves one special Trading Station, fifth opens automatically",()=>{
 let s=make("deep-frontier");const {a,id}=capture(s);
 const p=s.scenario.pods,g=geometry(s),first=Object.entries(p.unclaimed).find(([v,k])=>k!==id);
 delete p.unclaimed[first[0]];p.secured[0].push(first[1]);
 const occupied=new Set(s.stations.flatMap(t=>g.edges[t.edge].ends));
 const coast=Object.values(g.edges).find(e=>e.ends.every(v=>!occupied.has(v))&&
   e.tiles.every(k=>s.tiles.find(t=>t.id===k).resource!=="unknown")&&
   e.tiles.filter(k=>s.tiles.find(t=>t.id===k).resource!=="open").length===1);
 assert.ok(coast);s.buildings[coast.ends[0]]={owner:0,kind:"habitat"};
 s=send(s,a);s=choose(s,"secure");
 assert.equal(s.scenario.pods.secured[0].length,2);
 assert.equal(s.effects.queue[0].key,"pod-port");
 const stationCount=s.stations.length;
 s=send(s,legal(s,0)[0]);s=finish(s);
 assert.equal(s.stations.length,stationCount+1);assert.equal(s.scenario.pods.harbors.length,4);
 assert.equal(s.scenario.pods.pendingPort[0],false);check(s);

 let t=make("deep-frontier");const reward=capture(t),p2=t.scenario.pods;
 const retained=Object.entries(p2.unclaimed).filter(([v,k])=>k!==reward.id).slice(0,4);
 for(const [v,k] of retained){delete p2.unclaimed[v];p2.secured[0].push(k)}
 p2.stock[reward.id]="bundle";
 t=send(t,reward.a);t=finish(t);
 assert.equal(t.scenario.pods.secured[0].length,4);assert.ok(t.scenario.pods.spent.includes(reward.id));check(t);
});
test("Salvage island bonus is earned once per connected revealed island",()=>{
 const s=make("salvage-fields"),g=geometry(s);s.phase="action";
 const t=g.tiles.find(t=>s.tiles.find(x=>x.id===t.id).resource==="unknown"&&
   !t.neighbors.some(n=>g.tiles.find(t=>t.id===n)?.region==="home"));
 assert.ok(t);
 const current=s.tiles.find(x=>x.id===t.id);current.resource="M";current.number=6;
 settleRegion(s,0,t.corners[0]);assert.equal(s.territories[0].bonus.length,1);
 settleRegion(s,0,t.corners[2]);assert.equal(s.territories[0].bonus.length,1);
 settleRegion(s,1,t.corners[2]);assert.equal(s.territories[1].bonus.length,1);
});
