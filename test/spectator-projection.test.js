import test from "node:test";
import assert from "node:assert/strict";
import {create,createIsolatedV4,project,step} from "../src/rules/engine.js";
import {installSpatial,frontier,geometry} from "../src/rules/frontier.js";
import {boardPoints,score} from "../src/rules/world.js";
import {usesProgress} from "../src/v4-profiles.js";
import {spatial} from "../src/spatial.js";
import {scenarios,v4Scenarios,options} from "../src/profiles.js";
import {projectSpectator,publicEvents} from "../server/spectator-projection.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const denied=new Set(["hand","cards","resources","basic","commodities","development","held","layout","seed","initial","log","fog","deck","deckSize","available","owed","offer","lastTrade","progressChoice","choice","effect","privateIds","targets","rewardCards","stationBag","known","pendingPort","retreat","contract","token","proof","email","memory"]);
function audit(s,v){
 assert.equal(v.version,s.version);assert.equal(v.revision,s.revision);assert.equal(v.players.length,s.players.length);
 assert.deepEqual(v.actions,[]);
 assert.deepEqual(v.tiles.map(t=>t.resource),s.tiles.map(t=>t.resource));
 assert.equal(v.geometry.tiles.length,s.tiles.length);
 const {vertices,edges,tiles}=v.geometry;
 assert.ok(tiles.every(t=>t.corners.length===6&&t.corners.every(id=>vertices[id]?.id===id&&Number.isFinite(vertices[id].x)&&Number.isFinite(vertices[id].y))));
 assert.ok(tiles.every(t=>t.sides.length===6&&t.sides.every(id=>edges[id]?.id===id&&edges[id].ends.length===2&&edges[id].ends.every(e=>vertices[e]))));
 for(const [id,e] of Object.entries(edges))assert.equal(e.id,id);
 for(const [id,p] of Object.entries(vertices))assert.equal(p.id,id);
 function walk(value,path=""){
   if(value&&typeof value==="object")for(const [k,x] of Object.entries(value)){
      assert.ok(!denied.has(k),path+"."+k);walk(x,path+"."+k);
   }
 }
 walk(v);
 for(const t of v.tiles)if(t.resource==="unknown")assert.equal(t.number,null);
 assert.ok(v.geometry.tiles.every(t=>!("kind" in t)&&!("resource" in t)));
 for(const p of v.players){
   const actual=s.players[p.id],dev=actual.cards.filter(c=>c.kind==="point").length;
   const progress=usesProgress(s)?s.progressStock.players[p.id].awards.length:0;
   assert.equal(p.vpCards,dev+progress);
   assert.equal(p.points,(s.phase==="finished"?boardPoints(s,actual,frontier(s)?geometry(s):undefined):actual.points)+dev);
 }
 assert.ok(!v.encounters?.locations.some(x=>"rank" in x));
}
test("all stable 106 profile combinations have neutral geometry and private-field exclusions",()=>{
 let checked=0;
 for(const gameType of ["base","ascendancy","frontier","dominion"]){
   const specs=gameType==="base"||gameType==="ascendancy"?[null]:
      gameType==="frontier"?[...scenarios.map(x=>({...x,mapRevision:2025,legacy:true})),...v4Scenarios.filter(x=>x.gameType==="frontier")]:v4Scenarios.filter(x=>x.gameType==="dominion");
   for(const spec of specs)for(const seats of [3,4,5,6].filter(n=>!spec?.maxSeats||n<=spec.maxSeats))for(const mode of options(gameType,seats,spec?.id)){
     const config={gameType,seats,mode,fair:true,...(gameType==="ascendancy"?{rulesetVersion:1}:{}),...(spec?{scenarioId:spec.id,mapRevision:spec.mapRevision,rulesetVersion:1}:{})};
     if(spec&&!spec.legacy&&seats>spec.maxSeats)continue;
     const rng=seeded(88+seats);
     let state=spec&&!spec.legacy?createIsolatedV4(config,rng):create(config,rng);
     const v=projectSpectator(state);audit(state,v);
     const fixture=structuredClone(state);
     if(usesProgress(fixture)){
       const award=Object.keys(fixture.progressStock.cards).find(k=>fixture.progressStock.cards[k].publicAward);
       assert.ok(award);
       fixture.progressStock.players[0].awards.push(award);
       const pile=fixture.progressStock.piles[fixture.progressStock.cards[award].pile];
       pile.splice(pile.indexOf(award),1);
       score(fixture,frontier(fixture)?geometry(fixture):undefined);
       assert.equal(projectSpectator(fixture).players[0].vpCards,1);
       assert.equal(projectSpectator(fixture).players[0].points,fixture.players[0].points);
     }else{
       fixture.players[1].cards.push({kind:"point",turn:0},{kind:"guardian",turn:0});
       const before=JSON.stringify(fixture);
       const pub=projectSpectator(fixture);
       assert.equal(pub.players[1].vpCards,1);
       assert.equal(pub.players[1].points,state.players[1].points+1);
       assert.equal(pub.players[1].cards,undefined);
       assert.equal(pub.players[1].development,undefined);
       assert.equal(JSON.stringify(fixture),before);
       for(const viewer of [null,...fixture.players.map(p=>p.id)])assert.equal(project(fixture,viewer).players[1].points,pub.players[1].points);
       fixture.players[1].cards[1].kind="roads";
       assert.deepEqual(projectSpectator(fixture),pub);
     }
     let mem=emptyTurn();
     for(let i=0;i<24&&state.phase!=="finished";i++){
       const actor=decision(state),action=chooseBot(project(state,actor),actor,"Easy",mem,()=>rng(100000)/100000);
       const next=step(state,{version:state.version,id:"scenario-"+i,actor,revision:state.revision,action},rng);
       audit(next,projectSpectator(next));publicEvents(state,next);state=next;mem=advance(mem,action);
     }
     checked++;
   }
 }
 assert.equal(checked,106);
});
test("rapid rolls emit once per accepted revision; no private action/log or hidden rewards",()=>{
 const source=seeded(33),random=seeded(28),s0=create({seats:3,mode:"fixed"},source);
 let s=s0,m=emptyTurn(),rolls=0;
 for(let i=0;i<100;i++){
   if(s.phase==="finished")break;
   const actor=decision(s),action=chooseBot(project(s,actor),actor,"Easy",m,()=>random(100000)/100000);
   const next=step(s,{version:s.version,id:"p"+i,actor,revision:s.revision,action},source);
   const v=projectSpectator(next);audit(next,v);
   const events=publicEvents(s,next),dice=events.filter(e=>e.type==="dice");
   assert.equal(dice.length,Number(next.lastRoll?.revision===next.revision));
   rolls+=dice.length;m=advance(m,action);s=next;
 }
 assert.ok(rolls>3);
});

test("1.5.0 paused Base and Ascendancy snapshots can be repaired without Match state or new sequence",async()=>{
 const {repairSnapshotGeometry}=await import("../server/spectator-projection.js");
 for(const gameType of ["base","ascendancy"])for(const seats of [3,6]){
  const config={gameType,seats,mode:"fixed",fair:true,...(gameType==="ascendancy"?{rulesetVersion:1}:{})};
  const v=projectSpectator(create(config,seeded(23+seats)));
  const saved={view:{...v,geometry:{...v.geometry,vertices:{size:{tiles:[]},get:{tiles:[]}},edges:{size:{ends:[],tiles:[]}}}},names:["A","B","C"],bots:[],closed:null};
  const initial=JSON.stringify(saved);
  const out=repairSnapshotGeometry(saved);
  assert.deepEqual(out.view,v);
  assert.deepEqual(out.names,saved.names);
  assert.equal(JSON.stringify(saved),initial);
  assert.equal(repairSnapshotGeometry(out),out);
  // Invalid/foreign tile graph should fail closed rather than silently guess geometry.
  const mismatch={...saved,view:{...saved.view,geometry:{...saved.view.geometry,tiles:[{...saved.view.geometry.tiles[0],x:999},...saved.view.geometry.tiles.slice(1)]}}};
  assert.equal(repairSnapshotGeometry(mismatch),mismatch);
 }
});
