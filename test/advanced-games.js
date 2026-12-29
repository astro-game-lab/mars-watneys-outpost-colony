import {create,step,project,replay} from "../src/rules/engine.js";
import {chooseBot,levels} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
import {ledgerFor} from "../src/profiles.js";
import assert from "node:assert/strict";
for(const seats of [3,4,5,6])for(const mode of ["fixed","variable"])for(const level of levels){
 let plays=0,answers=0;try{const draw=seeded(200+seats),random=seeded(85);
 let s=create({gameType:"ascendancy",mode,seats,rulesetVersion:1},draw),memory=emptyTurn();
 const caps=ledgerFor(s.config).caps;
 while(s.turn<1000 && s.phase!=="finished"){
   assert.ok(s.revision<6000);
   const actor=decision(project(s));
   const view=project(s,actor);
   assert.ok(!view.draws&&!view.decisions&&!view.log);
   assert.equal(actor,decision(s));
   assert.ok(!view.progressFlow&&!view.progressStock);
   for(const [i,p] of view.progress.entries())if(i!==actor)assert.ok(!p.hand);
   const stock=s.progressStock, ids=[...Object.values(stock.piles).flat(),...stock.players.flatMap(p=>[...p.privateIds,...p.awards])];
   assert.equal(ids.length,54);assert.equal(new Set(ids).size,54);
   const action=chooseBot(view,actor,level,memory,()=>random(100000)/100000);
   plays+=Number(action?.type==="playProgress");answers+=Number(s.phase==="progress");try{s=step(s,{version:3,id:"s"+s.revision,revision:s.revision,actor,action},draw)}
   catch(error){console.log(seats,mode,level,s.turn,s.revision,s.phase,action?.type);throw error}
   memory=advance(memory,action);
   for(const k in caps)assert.equal(s.players.reduce((n,p)=>n+p.hand[k],s.bank[k]),caps[k]);
 }
 assert.equal(s.phase,"finished");assert.deepEqual(replay(s),s);
 console.log(seats,mode,level,s.turn,s.revision,s.raid.arrivals,s.winner,s.phase,plays,answers); }catch(e){throw e}
}
