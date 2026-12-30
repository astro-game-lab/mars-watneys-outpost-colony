import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,legal,project,replay} from "../src/rules/engine.js";
import {geometry,mapForV4} from "../src/rules/frontier.js";
import {newSpatial} from "../src/v4-spatial.js";
import {numberCandidates,swapNumberTokens} from "../src/rules/v4-numbers.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {seeded} from "./scenario.js";
const config=seats=>({gameType:"dominion",scenarioId:"dwindling-reserves",seats,mode:"variable",mapRevision:2021,rulesetVersion:1});
const make=(seats=3)=>createIsolatedV4(config(seats),seeded(61));
const send=(s,action,actor=s.active)=>step(s,{id:"c"+s.revision,version:4,revision:s.revision,actor,action},seeded(17));
const T=(s,id)=>s.tiles.find(t=>t.id===id);
function check(s){
 const p=s.scenario.numbers,ids=[...p.reserve,...Object.values(p.assigned)];
 assert.equal(ids.length,Object.keys(p.tokens).length);assert.equal(new Set(ids).size,ids.length);
 for(const t of s.tiles)assert.equal(t.number,Object.hasOwn(p.assigned,t.id)?p.tokens[p.assigned[t.id]]:null);
}
function approach(s){
 s.phase="action";const g=geometry(s),p=s.scenario.numbers;
 move(s.bank,s.players[0].hand,{P:3,M:3,O:3},s.config.seats,ledgerFor(s.config));
 for(const id of p.remote.filter(k=>T(s,k).number===null&&!["open","barren"].includes(T(s,k).resource))){
  for(const edge of g.tiles.find(t=>t.id===id).sides){
   for(const v of g.edges[edge].ends){
    s.buildings[v]={owner:0,kind:"habitat"};
    const a=legal(s,0).find(a=>["road","rover"].includes(a.type)&&a.edge===edge);
    if(a)return {a,target:id,v};
    delete s.buildings[v];
   }
  }
 }
 throw Error("Missing approach");
}
test("Dwindling Reserves layouts and number pool counts, eight Outposts, private reserve",()=>{
 for(const seats of [3,4]){
  for(let seed=0;seed<64;seed++){
   const m=newSpatial(config(seats),seed);assert.equal(m.graph.tiles.length,seats===3?49:63);
   assert.equal(m.graph.regions.home.length,seats===3?14:19);
   assert.equal(m.graph.regions.remote.length,seats===3?20:26);
   assert.equal(m.assignment.filter(t=>t.number!==null).length,seats===3?14:18);
  }
  const s=make(seats);assert.equal(s.goal,20);
  assert.equal(project(s,0).players[0].inventory.base,8);
  assert.equal(project(s,0).productionNumbers.reserve,seats===3?4:5);
  assert.ok(!project(s,0).scenario&&!project(s,0).effects);
  assert.deepEqual(replay(s,mapForV4),s);check(s);
 }
});
test("new route consumes number reserve; source transfer mandatory after depletion and does not alter graph",()=>{
 let s=make();const {a,target}=approach(s),before=s.scenario.numbers.reserve.length,g=geometry(s);
 s=send(s,a);assert.ok(T(s,target).number!==null);
 assert.ok(s.scenario.numbers.reserve.length<before);assert.equal(s.phase,"action");check(s);
 assert.equal(geometry(s),g);
 const p=s.scenario.numbers;
 for(const id of p.reserve.slice()){
   const target=p.remote.find(k=>T(s,k).number===null&&!["open","barren"].includes(T(s,k).resource));
   T(s,target).number=p.tokens[id];p.assigned[target]=id;p.reserve.shift();
 }
 const next=approach(s);s=send(s,next.a);
 assert.equal(s.phase,"effect");assert.equal(project(s,0).effect.kind,"number-source");
 assert.ok(project(s,0).effect.destination);assert.equal(project(s,1).effect.destination,undefined);
 assert.throws(()=>send(s,{type:"end"}));
 for(let j=0;s.phase==="effect"&&j<20;j++){
   const cmd=legal(s,0)[0],dest=project(s,0).effect.destination,n=T(s,cmd.target).number;
   const token=s.scenario.numbers.assigned[cmd.target];
   s=send(s,cmd);
   assert.equal(T(s,cmd.target).number,null);
   assert.equal(T(s,dest).number,n);assert.equal(s.scenario.numbers.assigned[dest],token);
 }
 assert.equal(s.phase,"action");check(s);
});
test("fallback ladder progressively relaxes red adjacency, own building, then remaining production",()=>{
 const s=make(),g=geometry(s),p=s.scenario.numbers;
 const dest=p.remote.find(k=>!["open","barren"].includes(T(s,k).resource)&&g.tiles.find(t=>t.id===k).neighbors.some(n=>p.remote.includes(n)));
 const neighbor=g.tiles.find(t=>t.id===dest).neighbors.find(n=>p.remote.includes(n));T(s,neighbor).number=8;
 const red=p.home.find(k=>T(s,k).number===6),v=g.tiles.find(t=>t.id===red).corners.find(v=>g.vertices[v].tiles.some(k=>k!==red&&p.home.includes(k)));
 s.buildings[v]={owner:0,kind:"base"};
 // Eliminate competing own adjacent candidates from the fixture, retaining
 // one black source not adjacent and another production neighbor for red.
 const black=p.home.find(k=>T(s,k).number===3&&!g.vertices[v].tiles.includes(k));
 const adj=g.vertices[v].tiles.find(k=>k!==red&&p.home.includes(k));
 // When adjacent black is available, it is the strict valid choice.
 T(s,adj).number=5;
 assert.ok(numberCandidates(s,0,dest).every(k=>![6,8].includes(T(s,k).number)&&g.tiles.find(t=>t.id===k).corners.includes(v)));
 // Both eligible sources are red and neighboring destination is red.
 // Relax only the first rule: ownership and another producing tile remain.
 T(s,adj).number=8;
 p.assigned=Object.fromEntries([[red,p.assigned[red]],[adj,p.assigned[adj]]]);
 assert.deepEqual(new Set(numberCandidates(s,0,dest)),new Set([red,adj]));
 // Separately prove no-own-building fallback and last-production fallback.
 s.buildings={};assert.ok(numberCandidates(s,0,dest).length>0);
 s.buildings[v]={owner:0,kind:"base"};
 p.assigned=Object.fromEntries([[red,p.assigned[red]]]);
 for(const id of p.home)if(id!==red)T(s,id).number=null;
 assert.deepEqual(numberCandidates(s,0,dest),[red]);
});
test("Recalibration preserves number identity while depletion leaves terrain distinct",()=>{
 const s=make(),p=s.scenario.numbers,[a,b]=Object.keys(p.assigned),idA=p.assigned[a],idB=p.assigned[b];
 const old=T(s,a).number;swapNumberTokens(s,a,b);
 assert.equal(p.assigned[a],idB);assert.equal(p.assigned[b],idA);assert.equal(T(s,b).number,old);
 check(s);
});
