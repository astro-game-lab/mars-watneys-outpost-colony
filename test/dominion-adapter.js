import assert from "node:assert/strict";
import {solo} from "../src/solo.js";
import {installV4,options} from "../src/profiles.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
import {colors} from "../src/art.js";
installSpatial(spatial);installV4();
let count=0,commands=0;
for(const spec of v4Scenarios)for(const seats of [3,4,5,6].filter(n=>n<=spec.maxSeats))for(const mode of options(spec.gameType,seats,spec.id)){
 const config={gameType:spec.gameType,scenarioId:spec.id,seats,mode,rulesetVersion:1,mapRevision:spec.mapRevision};
 const level=["Easy","Medium","Hard"][count%3];
 const g=solo({profile:{name:"Tester",color:colors[0],level},config},seeded(400+seats));
 let view=g.view(0),memory=emptyTurn();
 assert.throws(()=>g.view(1));
 while(view.phase!=="finished"&&view.revision<12000){
  assert.ok(!view.initial&&!view.log&&!view.effects&&!view.scenario);
  for(const p of view.players.slice(1))assert.ok(!p.hand&&!p.cards);
  if(decision(view)===0){
   const action=chooseBot(view,0,level,memory);
   view=g.submit({id:"player-"+view.revision,version:4,revision:view.revision,actor:0,action});
   memory=advance(memory,action);
  }else{
   const result=g.tick();view=result.view;
   assert.equal(typeof result.report,"string");
   // The adapter reports no opponent command or private payload.
   assert.deepEqual(Object.keys(result).sort(),["actor","report","view"]);
   memory=emptyTurn();
  }
 }
 assert.equal(view.phase,"finished");
 count++;commands+=view.revision;
 console.log(spec.id,seats,mode,level,view.revision,view.winner);
}
console.log("PASS",count,"solo adapter games",commands,"commands");
