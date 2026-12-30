// Complete isolated games, using projected-seat actions only. No state edits.
import assert from "node:assert/strict";
import {createIsolatedV4,step,project,replay} from "../src/rules/engine.js";
import {installSpatial,mapForV4,geometry} from "../src/rules/frontier.js";
import {options,ledgerFor} from "../src/profiles.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {boardFor} from "../src/rules/world.js";
import {spatial} from "../src/spatial.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const scenarios=["beyond-the-outpost","across-the-barrens","uncharted-lands","lost-expedition","science-exchange","salvage-fields","deep-frontier","dwindling-reserves","water-lifeline","forbidden-zone","sentinel-outbreak"];
let games=0,commands=0;
for(const scenarioId of scenarios)for(const seats of [3,4,5,6].filter(n=>n<=v4Scenarios.find(p=>p.id===scenarioId).maxSeats))for(const mode of options(v4Scenarios.find(p=>p.id===scenarioId).gameType,seats,scenarioId)){
 if(process.argv[2]&&process.argv[2]!==scenarioId+":"+seats+":"+mode)continue;
 const spec=v4Scenarios.find(p=>p.id===scenarioId),progressive=spec.capabilities.progress;
 const input={gameType:spec.gameType,scenarioId,seats,mode,rulesetVersion:1,mapRevision:spec.mapRevision};
 const source=seeded(300+seats),random=seeded(72),caps=ledgerFor(input).caps;
 let s=createIsolatedV4(input,source),memory=emptyTurn(),cards=0,raids=0,first=true;
 while(s.phase!=="finished"&&s.turn<1800&&s.revision<12000){
   const actor=decision(s),view=project(s,actor);
   assert.equal(actor,decision(project(s)));
   assert.ok(!view.initial&&!view.log&&!view.progressStock&&!view.effects&&!view.starts);
   for(const p of view.players)if(p.id!==actor)assert.ok(!p.hand&&!p.cards);
   if(s.scenario.encounters){const p=s.scenario.encounters;for(const card of view.encounters.locations)if(card.rank)assert.equal(card.rank,p.known[actor][p.markers[card.vertex]]);}
   if(s.phase==="roll"&&first){first=false;
     for(const p of s.players){
       assert.equal(Object.values(s.buildings).filter(b=>b.owner===p.id&&b.kind==="base").length,progressive?1:0);
       assert.equal(Object.values(s.buildings).filter(b=>b.owner===p.id&&b.kind==="habitat").length,!progressive||["science-exchange","deep-frontier","water-lifeline","forbidden-zone"].includes(scenarioId)?2:1);
     }
   }
   let action;
   try{
     action=chooseBot(view,actor,process.env.BOT_LEVEL??"Medium",memory,()=>random(100000)/100000);
     assert.ok(action);
     cards+=Number(action.type==="playProgress");
     s=step(s,{version:4,id:"d"+s.revision,revision:s.revision,actor,action},source);
   }catch(e){console.log("FAILED",input,JSON.stringify({actor,action,phase:s.phase,revision:s.revision,turn:s.turn,view}));throw e;}
   memory=advance(memory,action);
   for(const k of Object.keys(caps))assert.equal(s.players.reduce((n,p)=>n+p.hand[k],s.bank[k]),caps[k]);
   if(progressive){
     const stock=s.progressStock,ids=[...Object.values(stock.piles).flat(),...stock.players.flatMap(p=>[...p.privateIds,...p.awards])];
     assert.equal(ids.length,54);assert.equal(new Set(ids).size,54);
     assert.equal(s.deck.length,0);
   }else{
     assert.ok(!s.progressStock&&!s.units&&!s.raid);
     assert.deepEqual([...s.deck,...s.players.flatMap(p=>[...p.cards.map(c=>c.kind),...p.played])].sort(),boardFor(seats).deck.slice().sort());
   }
   assert.equal(s.army,null);
   if(s.scenario.outbreak){
     const p=s.scenario.outbreak,ids=[...p.supply,...Object.values(p.occupied).flat(),...p.cleared];
     assert.equal(ids.length,18);assert.equal(new Set(ids).size,18);
     assert.equal(s.travel,null);assert.equal(s.pirate,null);
   }
   if(s.research){
     assert.equal(s.route,null);
     assert.equal(s.research.reserve+s.research.sites.reduce((n,x)=>n+x.supply,0)+
       s.research.data.reduce((n,x)=>n+x,0),seats>4?70:50);
   }
   if(s.expedition)assert.ok(!s.rewardCards);
   if(s.scenario.encounters){
     const p=s.scenario.encounters,ids=[...Object.values(p.markers),...p.claimed.flat()];
     assert.equal(ids.length,19);assert.equal(new Set(ids).size,19);

   }
   if(s.scenario.pipeline){
     const p=s.scenario.pipeline;assert.equal(Object.keys(p.sites).length,9);
     assert.ok(p.credits.reduce((sum,x)=>sum+x,0)<=18);
     assert.equal(s.tiles.find(t=>t.id===p.basin).resource,p.complete?"open":"barren");
   }
   if(s.scenario.numbers){
     const p=s.scenario.numbers,ids=[...p.reserve,...Object.values(p.assigned)];
     assert.equal(ids.length,Object.keys(p.tokens).length);assert.equal(new Set(ids).size,ids.length);
     for(const t of s.tiles)assert.equal(t.number,Object.hasOwn(p.assigned,t.id)?p.tokens[p.assigned[t.id]]:null);
   }
   if(s.scenario.pods){
     const p=s.scenario.pods,e=s.effects.queue[0];
     const ids=[...Object.values(p.unclaimed),...p.reserve,...p.removed,...p.spent,...p.secured.flat(),
       ...p.work.filter(w=>w.kind==="pod").map(w=>w.id),...(e?.key==="pod-choice"?[e.payload.id]:[])];
     assert.equal(ids.length,20);assert.equal(new Set(ids).size,20);
     assert.equal(s.fog.terrain.length,s.tiles.filter(t=>t.resource==="unknown").length);
   }
   const g=geometry(s);
   for(const key of Object.keys(s.roads))assert.ok(g.edges[key]&&!Object.hasOwn(s.rovers,key));
   for(const key of Object.keys(s.units??{}))assert.ok(g.vertices[key]&&!s.buildings[key]);
   raids=s.raid?.arrivals??0;
   if(s.revision%600===0)console.log("checkpoint",scenarioId,seats,mode,s.turn,s.players.map(p=>p.points),raids,cards);
 }
 console.log(scenarioId,seats,mode,s.phase,"turn",s.turn,"commands",s.revision,"raids",raids,"progress",cards,"points",s.players.map(p=>p.points),...(s.scenario.pipeline?["pipeline",Object.values(s.scenario.pipeline.sites).filter(Boolean).length,s.scenario.pipeline.credits]:[]),...(s.scenario.encounters?["encounters",s.scenario.encounters.claimed.map(a=>a.length),s.scenario.encounters.crossed.map(Boolean)]:[]),...(s.scenario.outbreak?["outbreak",s.scenario.outbreak.deployed,s.scenario.outbreak.cleared.length]:[]));
 assert.equal(s.phase,"finished");
 assert.deepEqual(replay(s,mapForV4),s);
 games++;commands+=s.revision;
}
console.log("PASS",games,"games,",commands,"commands, exact replay");
