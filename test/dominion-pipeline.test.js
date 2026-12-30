import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,legal,project,replay} from "../src/rules/engine.js";
import {geometry,mapForV4} from "../src/rules/frontier.js";
import {newSpatial} from "../src/v4-spatial.js";
import {isCoastal,roverBranchAllowed,homeVertex,remoteVertex,pipelineUpdate} from "../src/rules/v4-pipeline.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {seeded} from "./scenario.js";
const config=seats=>({gameType:"dominion",scenarioId:"water-lifeline",seats,mode:"variable",mapRevision:2021,rulesetVersion:1});
const make=(seats=3)=>createIsolatedV4(config(seats),seeded(71));
const send=(s,a,actor=s.active,draw=()=>0)=>step(s,{id:"c"+s.revision,version:4,revision:s.revision,actor,action:a},draw);
const fund=(s,id,bundle)=>move(s.bank,s.players[id].hand,bundle,s.config.seats,ledgerFor(s.config));
const guardian=(s,v,owner,ready=true,rank=1)=>s.units[v]={id:"unit-"+v,owner,rank,ready,activated:-1};
const tile=(s,key)=>s.tiles.find(t=>t.id===key);
test("49-cell Water Lifeline layout, fixed dry fields and nine pipeline sites",()=>{
 for(const seats of [3,4]){
  for(let seed=0;seed<64;seed++){
   const m=newSpatial(config(seats),seed);
   assert.equal(m.graph.tiles.length,49);assert.equal(m.graph.regions.home.length,25);
   assert.equal(m.graph.regions.remote.length,5);assert.equal(m.assignment.filter(x=>x.number!==null).length,26);
   assert.equal(m.graph.markers.filter(x=>x.type==="pipeline").length,9);
  }
  const s=make(seats);assert.equal(s.goal,seats===3?21:18);assert.deepEqual(replay(s,mapForV4),s);
  assert.equal(project(s,0).pipeline.complete,false);assert.equal(project(s,0).pipeline.dry.length,6);
  assert.ok(!s.starts.travel);
 }
});
test("coastal opening requires Rover, last placement must be coastal, no remote Habitat or branching",()=>{
 let s=make(),g=geometry(s);s.phase="initialHabitat";s.queue=[0,1,2];
 const legalSites=legal(s,0);assert.ok(legalSites.length&&legalSites.every(a=>isCoastal(s,a.vertex)));
 const target=legalSites[0];s=send(s,target);
 assert.ok(legal(s,0).length&&legal(s,0).every(a=>a.type==="rover"));
 s.phase="action";fund(s,0,{M:3,O:3,P:3,F:3});
 const v=Object.keys(g.vertices).find(v=>!s.buildings[v]&&g.incident[v].length>=3);
 const [a,b]=g.incident[v];s.rovers[a]=0;s.rovers[b]=0;
 assert.equal(roverBranchAllowed(s,v,0),false);
 const remote=Object.keys(g.vertices).find(v=>remoteVertex(s,v));
 s.rovers[g.incident[remote][0]]=0;
 assert.ok(!legal(s,0).some(a=>a.vertex===remote&&["habitat","deploy"].includes(a.type)));
});
test("two ready Guardians build immediately, rank irrelevant and readiness retained",()=>{
 let s=make(),g=geometry(s),id=Object.keys(s.scenario.pipeline.sites)[0];
 const [a,b]=g.tiles.find(t=>t.id===id).corners;s.phase="action";
 guardian(s,a,0,true,3);guardian(s,b,1,true,1);
 pipelineUpdate(s);
 assert.equal(s.scenario.pipeline.sites[id],true);
 assert.ok(s.units[a].ready&&s.units[b].ready);
 assert.equal(s.scenario.pipeline.credits[0],1);assert.equal(s.scenario.pipeline.credits[1],1);
 const credits=[...s.scenario.pipeline.credits];pipelineUpdate(s);assert.deepEqual(s.scenario.pipeline.credits,credits);
 s=make();const key=Object.keys(s.scenario.pipeline.sites)[0],vs=g.tiles.find(t=>t.id===key).corners;
 guardian(s,vs[0],0);guardian(s,vs[2],0,false);s.phase="action";fund(s,0,{F:1});
 s=send(s,{type:"ready",vertex:vs[2]});
 assert.equal(s.scenario.pipeline.credits[0],2);assert.ok(s.units[vs[2]].ready);
});
test("penultimate segment restores dry Food; automatic final segment pays no points",()=>{
 let s=make(),g=geometry(s),p=s.scenario.pipeline,dry=p.dry[0];
 const v=g.tiles.find(t=>t.id===dry).corners[0];s.buildings[v]={owner:0,kind:"base"};s.phase="roll";
 const n=tile(s,dry).number,a=Math.max(1,n-6),b=n-a;
 let tape=[a-1,b-1,3];s=send(s,{type:"roll"},0,()=>tape.shift());
 assert.equal(s.players[0].hand.F,0);
 p=s.scenario.pipeline;const [first,last]=Object.keys(p.sites).slice(-2);
 for(const k in p.sites)if(k!==first&&k!==last)p.sites[k]=true;
 const corners=g.tiles.find(t=>t.id===first).corners.filter(v=>!g.tiles.find(t=>t.id===last).corners.includes(v));
 assert.ok(corners.length>=2);guardian(s,corners[0],0);guardian(s,corners[1],1);
 pipelineUpdate(s);assert.equal(p.complete,true);assert.ok(Object.values(p.sites).every(Boolean));
 assert.equal(tile(s,p.basin).resource,"open");assert.equal(p.credits[0]+p.credits[1],2);
 s.phase="roll";tape=[a-1,b-1,3];s=send(s,{type:"roll"},0,()=>tape.shift());
 assert.ok(s.players[0].hand.F>=2);
});
test("remote mining once per player per hub, stationed trade, exclusion from defense",()=>{
 let s=make(),g=geometry(s),p=s.scenario.pipeline,hub=p.remote.find(k=>tile(s,k).resource==="hub");
 const corners=g.tiles.find(t=>t.id===hub).corners;
 guardian(s,corners[0],0);guardian(s,corners[1],0,false);guardian(s,corners[2],1,false);
 s.phase="roll";let tape=[2,4,3];s=send(s,{type:"roll"},0,()=>tape.shift());
 assert.equal(s.phase,"hub");assert.equal(project(s,0).choicesDue,1);assert.equal(project(s,1).choicesDue,1);
 s=send(s,{type:"hub",resource:"M"},0);s=send(s,{type:"hub",resource:"F"},1);assert.equal(s.phase,"action");
 assert.equal(s.players[0].hand.M,1);assert.equal(s.players[1].hand.F,1);
 const port=s.stations.find(t=>t.resource!=="any"&&g.edges[t.edge].ends.some(v=>remoteVertex(s,v)));
 const at=g.edges[port.edge].ends.find(v=>remoteVertex(s,v));guardian(s,at,0);
 fund(s,0,{[port.resource]:2});assert.ok(legal(s,0).some(a=>a.type==="exchange"&&a.give===port.resource&&a.rate===2));
 s.phase="roll";s.raid.position=6;tape=[0,0,3];s=send(s,{type:"roll"},0,()=>tape.shift());
 assert.equal(s.lastRoll.raid.force[0],0);assert.equal(s.lastRoll.raid.force[1],0);
 assert.equal(s.travel,null);
});
test("simultaneous final two eligible sites credit both, then stop mining",()=>{
 let s=make(),p=s.scenario.pipeline,g=geometry(s);
 const [first,second]=Object.keys(p.sites).slice(-2);
 for(const k in p.sites)if(k!==first&&k!==second)p.sites[k]=true;
 const chosen=new Set([...g.tiles.find(t=>t.id===first).corners.slice(0,2),...g.tiles.find(t=>t.id===second).corners.slice(0,2)]);
 for(const v of chosen)guardian(s,v,0);
 pipelineUpdate(s);assert.equal(p.complete,true);assert.equal(p.credits[0],4);
 const hub=p.remote.find(k=>tile(s,k).resource==="hub"),v=g.tiles.find(t=>t.id===hub).corners[0];
 guardian(s,v,0);s.phase="roll";
 const dice=[2,4,3];s=send(s,{type:"roll"},0,()=>dice.shift());assert.equal(s.phase,"action");
 assert.equal(s.research,undefined);assert.ok(!s.claims);
});
test("Hydroponics still grants Food from dry adjacent terrain",async()=>{
 let s=make(),p=s.scenario.pipeline,g=geometry(s);
 s.buildings[g.tiles.find(t=>t.id===p.dry[0]).corners[0]]={owner:0,kind:"habitat"};
 s.phase="action";
 const pile=s.progressStock.piles.research,ix=pile.findIndex(k=>k.startsWith("hydroponics:"));
 pile.unshift(...pile.splice(ix,1));
 const {deal}=await import("../src/rules/card-stock.js"),id=pile[0];deal(s.progressStock,0,"research");
 s=send(s,{type:"playProgress",cardId:id});
 assert.ok(s.players[0].hand.F>=2);assert.equal(s.scenario.pipeline.complete,false);
});
