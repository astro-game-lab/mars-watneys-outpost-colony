import test from "node:test";
import assert from "node:assert/strict";
import {create,createIsolatedV4,project,step} from "../src/rules/engine.js";
import {installSpatial} from "../src/rules/frontier.js";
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
 function walk(value,path=""){
   if(value&&typeof value==="object")for(const [k,x] of Object.entries(value)){
      assert.ok(!denied.has(k),path+"."+k);walk(x,path+"."+k);
   }
 }
 walk(v);
 for(const t of v.tiles)if(t.resource==="unknown")assert.equal(t.number,null);
 assert.ok(v.geometry.tiles.every(t=>!("kind" in t)&&!("resource" in t)));
 for(const p of v.players)assert.equal(p.points,s.players[p.id].points);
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
