import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,legal,project,replay} from "../src/rules/engine.js";
import {geometry,mapForV4} from "../src/rules/frontier.js";
import {newSpatial} from "../src/v4-spatial.js";
import {encounterRemote,remoteCoast,encounterDefense} from "../src/rules/v4-encounters.js";
import {isCoastal} from "../src/rules/v4-pipeline.js";
import {destinations} from "../src/rules/units.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {deal} from "../src/rules/card-stock.js";
import {seeded} from "./scenario.js";
const config=seats=>({gameType:"dominion",scenarioId:"forbidden-zone",seats,mode:"variable",mapRevision:2021,rulesetVersion:1});
const make=(seats=3)=>createIsolatedV4(config(seats),seeded(71));
const send=(s,a,actor=s.active,draw=()=>0)=>step(s,{id:"c"+s.revision,version:4,revision:s.revision,actor,action:a},draw);
const fund=(s,id,bundle)=>move(s.bank,s.players[id].hand,bundle,s.config.seats,ledgerFor(s.config));
const guard=(s,v,owner=0,rank=1,ready=true)=>s.units[v]={id:"unit-"+v,owner,rank,ready,activated:-1};
function pathToCoast(s){
 const g=geometry(s),remote=Object.keys(g.vertices).find(v=>remoteCoast(s,v));
 const queue=[[remote,[]]],seen=new Set([remote]);
 for(const [v,path] of queue){
   if(g.initial.includes(v)){const road=g.incident[v].find(e=>g.edges[e].tiles.some(k=>g.regions.home.includes(k))&&
     g.edges[e].ends.some(w=>w!==v&&g.initial.includes(w)));
     if(road)return {v,remote,path,road,start:g.edges[road].ends.find(w=>w!==v)}
   }
   for(const e of g.incident[v].filter(k=>g.edges[k].tiles.length===1||
     g.edges[k].tiles.some(t=>g.regions["."].includes(t)))){
     const w=g.edges[e].ends.find(w=>w!==v);
     if(!seen.has(w)){seen.add(w);queue.push([w,[...path,e]])}
   }
 }
 throw Error("No crossing path");
}
test("Forbidden Zone inventories, concealed rank bag, goals and coastal setup",()=>{
 for(const seats of [3,4]){
  for(let seed=0;seed<64;seed++){
   const {graph,assignment}=newSpatial(config(seats),seed);
   assert.equal(graph.tiles.length,56);assert.equal(graph.regions.home.length,19);assert.equal(graph.regions.remote.length,16);
   assert.equal(graph.markers.filter(m=>m.type==="sentinel").length,19);
   assert.equal(assignment.filter(t=>t.number!==null).length,29);
  }
  const s=make(seats),stock=Object.values(s.scenario.encounters.stock);
  assert.equal(stock.filter(n=>n===1).length,6);assert.equal(stock.filter(n=>n===2).length,7);assert.equal(stock.filter(n=>n===3).length,6);
  assert.deepEqual(replay(s,mapForV4),s);assert.equal(s.goal,seats===3?21:18);
  const view=project(s,0);assert.ok(view.encounters.locations.every(m=>!m.rank));
  const other=structuredClone(s);for(const id in other.scenario.encounters.stock)other.scenario.encounters.stock[id]=3;
  assert.deepEqual(project(other,0),view);
  s.phase="initialHabitat";s.queue=Array.from({length:seats},(_,i)=>i);
  assert.ok(legal(s,0).every(a=>isCoastal(s,a.vertex)));
 }
});
test("one connected crossing, cannot return, remote walking and retrievable weaker Guardian",()=>{
 let s=make();const {v,remote,path,road,start}=pathToCoast(s),g=geometry(s);
 s.phase="action";s.buildings[v]={owner:0,kind:"habitat"};s.roads[road]=0;
 for(const e of path)s.rovers[e]=0;
 guard(s,start,0,2);
 assert.ok(legal(s,0).some(a=>a.type==="relocate"&&a.vertex===start&&a.to===remote));
 s=send(s,{type:"relocate",vertex:start,to:remote});
 assert.ok(s.scenario.encounters.crossed[0]);assert.equal(s.units[remote].ready,false);
 guard(s,start,0,2);
 assert.ok(!destinations(s,start,s.units[start]).filter(v=>encounterRemote(s,v)).length);
 s.units[remote].ready=true;s.units[remote].activated=-1;
 const dest=destinations(s,remote,s.units[remote]);
 assert.ok(dest.length&&dest.every(v=>encounterRemote(s,v)&&!remoteCoast(s,v)));
 const target=dest[0];guard(s,target,1,1);
 s=send(s,{type:"relocate",vertex:remote,to:target});
 assert.equal(s.phase,"retreat");assert.deepEqual(legal(s,0),[]);
 const retreat=legal(s,1)[0];assert.ok(encounterRemote(s,retreat.vertex));
 s=send(s,retreat,1);assert.equal(s.phase,"action");assert.equal(s.units[target].owner,0);assert.equal(s.units[retreat.vertex].owner,1);
});
test("own occupied landing allows alternate neighboring unoccupied coastline",()=>{
 const s=make(),{v,remote,path,road,start}=pathToCoast(s);
 s.phase="action";s.buildings[v]={owner:0,kind:"habitat"};s.buildings[remote]={owner:0,kind:"habitat"};
 s.roads[road]=0;for(const e of path)s.rovers[e]=0;guard(s,start,0,2);
 const moves=destinations(s,start,s.units[start]);
 assert.ok(moves.some(w=>w!==remote&&remoteCoast(s,w)));assert.ok(!moves.includes(remote));
});
test("each encounter rank, failed encounter privacy, one-use readiness, sixth success victory",()=>{
 for(const rank of [1,2,3]){
  let s=make(),p=s.scenario.encounters,[v,id]=Object.entries(p.markers)[0];p.stock[id]=rank;s.phase="action";
  guard(s,v,0,rank===1?1:rank-1);
  s=send(s,{type:"confront",vertex:v});
  assert.equal(s.units[v].ready,false);assert.equal(project(s,0).encounters.last.rank,rank);
  assert.equal(project(s,1).encounters.last.rank,undefined);
  if(rank===1){assert.equal(s.scenario.encounters.markers[v],undefined);assert.equal(s.players[0].points,1);}
  else{
    assert.ok(s.scenario.encounters.markers[v]);assert.equal(project(s,0).encounters.locations.find(m=>m.vertex===v).rank,rank);
    assert.equal(project(s,1).encounters.locations.find(m=>m.vertex===v).rank,undefined);
    fund(s,0,{F:1});s=send(s,{type:"ready",vertex:v});
    assert.ok(!legal(s,0).some(a=>a.type==="confront"));
    s.turn++;s.units[v].rank=rank;s=send(s,{type:"confront",vertex:v});assert.equal(s.players[0].points,1);
  }
 }
 let s=make(),p=s.scenario.encounters,entries=Object.entries(p.markers);
 for(const [v,id] of entries.slice(0,5)){delete p.markers[v];p.claimed[0].push(id)}
 const [v,id]=entries[5];p.stock[id]=1;guard(s,v);s.phase="action";
 s=send(s,{type:"confront",vertex:v});assert.equal(s.phase,"finished");assert.equal(s.winner,0);assert.equal(s.players[0].points,6);
});
test("remote and all-open Guardians neither defend nor deactivate; remote Outpost and progress targets excluded",()=>{
 let s=make(),g=geometry(s),p=s.scenario.encounters;
 const remote=Object.keys(g.vertices).find(v=>encounterRemote(s,v)),allOpen=Object.keys(g.vertices).find(v=>!encounterDefense(s,v)&&!encounterRemote(s,v)),
   home=g.initial.find(v=>encounterDefense(s,v));
 guard(s,remote,0,3);guard(s,allOpen,0,3);guard(s,home,0,1);
 s.phase="roll";s.raid.position=6;let tape=[0,0,3];s=send(s,{type:"roll"},0,()=>tape.shift());
 assert.equal(s.lastRoll.raid.force[0],1);assert.equal(s.units[remote].ready,true);assert.equal(s.units[allOpen].ready,true);assert.equal(s.units[home].ready,false);
 const v=Object.keys(g.vertices).find(v=>remoteCoast(s,v)&&!s.units[v]);
 s.buildings[v]={owner:0,kind:"habitat"};s.phase="action";fund(s,0,{F:2,W:3});
 assert.ok(!legal(s,0).some(a=>a.type==="base"&&a.vertex===v));
 const pile=s.progressStock.piles.research,i=pile.findIndex(k=>k.startsWith("recalibration:"));
 pile.unshift(...pile.splice(i,1));const cardId=pile[0];deal(s.progressStock,0,"research");
 s=send(s,{type:"playProgress",cardId});
 assert.ok(s.progressFlow.targets.every(k=>!p.remote.includes(k)));
});
test("a disconnected route cannot launch a crossing, and remote units cannot be targeted by Defection/Displacement",()=>{
 let s=make(),{v,remote,path,road,start}=pathToCoast(s);
 s.phase="action";s.roads[road]=0;for(const edge of path)s.rovers[edge]=0;guard(s,start,0,2);
 assert.ok(!destinations(s,start,s.units[start]).some(w=>encounterRemote(s,w)));
 s.buildings[v]={owner:0,kind:"habitat"};
 assert.ok(destinations(s,start,s.units[start]).includes(remote));
 guard(s,remote,1);
 for(const key of ["defection","displacement"]){
   const pile=s.progressStock.piles.security,i=pile.findIndex(k=>k.startsWith(key+":"));
   pile.unshift(...pile.splice(i,1));const cardId=pile[0];deal(s.progressStock,0,"security");
   s=send(s,{type:"playProgress",cardId});assert.equal(s.phase,"action");
   assert.equal(s.units[remote].owner,1);
 }
});
