import test from "node:test";
import assert from "node:assert/strict";
import {rulesFor,activeVersion,options,resolveProfile,ledgerFor,scenarios,v4Scenarios,dominionScenarios} from "../src/profiles.js";
import {create,createIsolatedV4,step,replay,project,legal} from "../src/rules/engine.js";
import {compileBoard} from "../src/profiles.js";
import {boardFor} from "../src/rules/world.js";
import {topologyView,terrainView} from "../src/rules/topology.js";
import {newContinuation,queueEffects,currentEffect,acceptEffect,effectView} from "../src/rules/continuation.js";
import {spatial} from "../src/spatial.js";
import {installSpatial,mapForV4} from "../src/rules/frontier.js";
import {v4Playable} from "../src/v4-profiles.js";
installSpatial(spatial);
import {seeded} from "./scenario.js";

const inputs=()=>v4Scenarios.flatMap(p=>Array.from({length:p.maxSeats-2},(_,i)=>i+3)
 .flatMap(seats=>options(p.gameType,seats,p.id).map(mode=>({
   gameType:p.gameType,scenarioId:p.id,seats,mode,rulesetVersion:1,mapRevision:p.mapRevision
 }))));
const syntheticGraph=compileBoard({cells:[{slot:[0,0],kind:"land",region:"home"},
 {slot:[2,0],kind:"open",region:"remote"},{slot:[1,1],kind:"barren",region:"home"}],
 starts:["home"]});
function trustedFixture(config,seed){
 const p=resolveProfile(config);
 if(p.mapRevision===2021&&["salvage-fields","deep-frontier","dwindling-reserves","water-lifeline","forbidden-zone","sentinel-outbreak"].includes(config.scenarioId))return mapForV4(config,seed);
 if(p.mapRevision===2025){
   const {seats,scenarioId,mode}=config;
   return spatial({gameType:"frontier",seats,scenarioId,mode},seed);
 }
 return {graph:syntheticGraph,assignment:syntheticGraph.tiles.map((t,i)=>({
   id:t.id,resource:["P","open","barren"][i],number:i===0?6:null}))};
}

test("40 named v4 combinations remain isolated from ordinary setup",()=>{
 assert.equal(scenarios.length,9);
 assert.equal(dominionScenarios.length,10);
 assert.equal(inputs().length,40);
 for(const c of inputs()){
   const p=resolveProfile(c),r=rulesFor(c);
   assert.equal(r.version,4);assert.equal(r.enabled,false);
   assert.throws(()=>activeVersion(c));
   assert.throws(()=>create(c),/Unsupported version/);
   assert.equal(p.profileId,[c.gameType,c.scenarioId,c.seats,c.mode,"v1"].join("/"));
   assert.equal(p.placement.rounds,p.placement.types.length);
   assert.equal(p.placement.types[1],c.gameType==="dominion"?"base":"habitat");
   assert.ok(Object.isFrozen(p.capabilities));
   assert.throws(()=>p.placement.types.push("base"));
   assert.equal(ledgerFor(c).keys.length,c.gameType==="dominion"?8:5);
   for(const bad of [{profileId:"invalid"},{rulesetVersion:2},{version:3},{mapRevision:2027}]){
     assert.throws(()=>resolveProfile({...c,...bad}));
   }
 }
 for(const bad of [{gameType:"dominion",scenarioId:"territories"},{gameType:"dominion"},
   {gameType:"dominion",scenarioId:"into-the-unknown"},{gameType:"dominion",scenarioId:"sentinel-outbreak"}])
   assert.throws(()=>rulesFor(bad));
 for(const p of v4Scenarios.filter(p=>p.maxSeats===4))
   for(const seats of [5,6])assert.throws(()=>options(p.gameType,seats,p.id));
});

test("isolated v4 openings conserve stock, strict command validation and replay",()=>{
 for(const c of inputs()){
   const source=seeded(42), state=createIsolatedV4(c,source,trustedFixture), progressive=c.gameType==="dominion";
   assert.equal(state.version,4);assert.equal(state.players.length,c.seats);
   assert.equal(state.deck.length>0,!progressive);
   assert.equal(!!state.progressStock,progressive);
   assert.equal(!!state.units,progressive);
   assert.equal(!!state.raid,progressive);
   assert.deepEqual(Object.keys(state.bank),ledgerFor(c).keys);
   if(progressive)assert.equal(Object.values(state.progressStock.piles).flat().length,54);
   const expected=JSON.stringify(state);
   const valid={version:4,actor:0,id:"first",revision:0,action:{type:"start"}};
   for(const bad of [{version:3},{actor:1},{revision:1},{id:""},{action:{type:"start",bad:1}}]){
     assert.throws(()=>step(state,{...valid,...bad},()=>{throw Error("unexpected draw");}));
     assert.equal(JSON.stringify(state),expected);
   }
   const s=step(state,valid,source);
   assert.throws(()=>step(s,valid,source),/Duplicate/);
   assert.throws(()=>step({...s,config:{...s.config,profileId:"bad"}},
     {...valid,id:"x",revision:1,actor:1},source));
   assert.deepEqual(replay(s,trustedFixture),s);
   assert.throws(()=>replay(s));
   assert.throws(()=>replay({...s,config:{...s.config,scenarioId:"missing"}},trustedFixture));
   const view=project(s,0), spectator=project(s);
   assert.ok(!view.initial&&!view.log&&!view.deck&&!view.progressStock&&!view.effects&&!view.starts);
   for(const p of spectator.players)assert.ok(!p.hand&&!p.cards);
   if(progressive){assert.equal(view.progress[0].held,0);assert.equal(view.progress[0].hand.length,0);
     assert.ok(view.progress.slice(1).every(x=>!x.hand));}
   else assert.equal(view.progress,undefined);
   assert.equal(legal(s,1).length,1);
   let opening=s;
   for(let i=0;i<100&&opening.phase==="start";i++)opening=step(opening,{
     version:4,id:"opening-"+i,revision:opening.revision,actor:opening.active,action:{type:"start"}
   },source);
   assert.notEqual(opening.phase,"start");
   assert.equal(opening.queue.length,c.seats*resolveProfile(c).placement.rounds);
   assert.deepEqual(replay(opening,trustedFixture),opening);
   if(v4Playable(opening))assert.ok(legal(opening,opening.active).length);
   else assert.deepEqual(legal(opening,opening.active),[]); // later stage owns actual placement

 }
});

test("neutral topology retains IDs and dynamic terrain independently",()=>{
 for(const graph of [boardFor(3).graph,boardFor(6).graph,syntheticGraph]){
  const t=topologyView(graph);
  assert.equal(t,topologyView(graph));
  assert.equal(t.tiles.length,graph.tiles.length);
  for(const tile of t.tiles){
   assert.equal(t.tile(tile.id),tile);
   for(const v of tile.corners)assert.ok(t.vertex(v).tiles.includes(tile.id));
   for(const e of tile.sides)assert.ok(t.edge(e).tiles.includes(tile.id));
   for(const n of t.neighbors(tile.id))assert.ok(t.neighbors(n).includes(tile.id));
  }
  for(const edge of t.edges)for(const v of edge.ends)
   assert.ok(t.incident(v).includes(edge));
  assert.throws(()=>t.tiles.push({}));
  const state={tiles:t.tiles.map(t=>({id:t.id,resource:"P",number:8}))};
  const dynamic=terrainView(state,graph);
  assert.equal(dynamic.productive(t.tiles[0].id),true);
  state.tiles[0].number=null;
  assert.equal(dynamic.productive(t.tiles[0].id),false);
  assert.equal(dynamic.topology,t);
 }
});

test("mandatory queue is ordered, serialized, actor-scoped and rejects stale or invalid choices",()=>{
 const empty=newContinuation(), queued=queueEffects(empty,"action",[
   {actor:1,kind:"pod-choice",key:"pod-preview",payload:{secret:"actual-reward"}},
   {actor:0,kind:"tile",key:"discover",payload:{hidden:"P"}}
 ],3);
 const copy=JSON.parse(JSON.stringify(queued)),targets=()=>["open","secure"];
 assert.deepEqual(currentEffect(copy),queued.queue[0]);
 assert.deepEqual(effectView(copy,0,targets),{id:"effect-0",actor:1,kind:"pod-choice"});
 assert.deepEqual(effectView(copy,1,targets).targets,["open","secure"]);
 assert.ok(!JSON.stringify(effectView(copy,1,targets)).includes("actual-reward"));
 for(const args of [[0,"effect-0","open"],[1,"effect-1","open"],[1,"effect-0","bad"]])
  assert.throws(()=>acceptEffect(copy,...args,targets));
 const first=acceptEffect(copy,1,"effect-0","secure",targets);
 assert.equal(first.resume,null);
 const second=acceptEffect(first.flow,0,"effect-1","tile-A",()=>["tile-A"]);
 assert.equal(second.resume,"action");
 assert.deepEqual(second.flow,{serial:2,queue:[],resume:null});
 assert.throws(()=>queueEffects(copy,"roll",queued.queue,3));
 assert.throws(()=>queueEffects(empty,"action",[{actor:4,kind:"tile",key:"discover"}],3));
});
