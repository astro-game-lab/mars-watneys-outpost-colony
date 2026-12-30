// Select real, reproducible states reached through legal play. Inject only in
// the local test Worker at room creation; no fixture or debug route is shipped.
import {createIsolatedV4,step,project,replay} from "../src/rules/engine.js";
import {mapForV4} from "../src/rules/frontier.js";
import {v4Scenarios} from "../src/v4-profiles.js";
import {service,source,lobby,command,chooseBot,decision} from "./service.js";
import {advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
const wanted={"deep-frontier":"pod-choice","dwindling-reserves":"number-source","forbidden-zone":"encounter","sentinel-outbreak":"victim"};
for(const [scenarioId,kind] of Object.entries(wanted)){
 const spec=v4Scenarios.find(x=>x.id===scenarioId);
 let selected;
 for(const seed of [303,403,503,603]){
  const draw=seeded(seed),rng=seeded(72);
  const config={gameType:spec.gameType,scenarioId,seats:3,mode:"variable",rulesetVersion:1,mapRevision:spec.mapRevision};
  let s=createIsolatedV4(config,draw),memory=emptyTurn();
  while(s.phase!=="finished"&&s.revision<12000){
   const actor=decision(s),v=project(s,actor),a=chooseBot(v,actor,"Medium",memory,()=>rng(100000)/100000);
   if(v.effect?.kind===kind||kind==="victim"&&v.phase==="victim"||kind==="encounter"&&a.type==="confront"){
    assert.deepEqual(replay(s,mapForV4),s);selected={s,actor,a};break;
   }
   s=step(s,{version:4,id:"fixture"+s.revision,revision:s.revision,actor,action:a},draw);memory=advance(memory,a);
  }
  if(selected)break;
 }
 assert.ok(selected,kind);
 const {s,actor,a}=selected;
 const script=source.replace("state: create(assignSeats(room.config))","state: "+JSON.stringify({...s,log:[]}));
 assert.notEqual(script,source);
 const path=await mkdtemp(tmpdir()+"/dominion-effect-");const srv=await service(script,path);
 try{
  const cs=Array.from({length:3},()=>srv.guest());
  const id=await lobby(cs,{seats:3,bots:[],mode:"variable",fair:true,private:true,gameType:spec.gameType,scenarioId,mapRevision:spec.mapRevision,rulesetVersion:1});
  const views=await Promise.all(cs.map(c=>c("poll",{id})));
  const own=views[actor],peer=views[(actor+1)%3];
  assert.deepEqual(own.view,project(s,actor));assert.ok(!peer.view.scenario&&!peer.view.effects&&!peer.view.progressStock);
  if(s.phase==="effect"){assert.ok(own.view.effect.targets.length>0);assert.ok(!peer.view.effect.targets&&!peer.view.effect.reward&&!peer.view.effect.destination);}
  if(kind==="encounter"){assert.ok(peer.view.encounters.locations.every(x=>!x.rank||project(s,peer.seat).encounters.locations.find(v=>v.vertex===x.vertex).rank===x.rank));}
  const req={id,command:command(own,a)};
  await cs[actor]("command",{id,command:{...req.command,action:{...a,target:"forbidden-target"}}},422);
  await srv.restart();
  assert.deepEqual((await cs[actor]("poll",{id})).view,own.view);
  const applied=await cs[actor]("command",req);assert.equal(applied.revision,own.revision+1);
  const receipt=await cs[actor]("command",req);assert.equal(receipt.duplicate,true);
  const other=(await cs[peer.seat]("poll",{id})).view;
  if(other.effect&&other.effect.actor!==peer.seat)assert.ok(!other.effect.reward&&!other.effect.targets&&!other.effect.destination);
  if(kind==="encounter"){
    const e=applied.view.encounters.last;
    assert.ok(Number.isInteger(e.rank));assert.ok(!other.encounters.last.rank);
  }
  console.log(scenarioId,kind,"legal state exact replay; private projection, invalid, restart and receipt passed");
 }finally{await srv.close();await rm(path,{recursive:true,force:true});}
}
