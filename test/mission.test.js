import test from "node:test";
import assert from "node:assert/strict";
import {create,project,createIsolatedV4,createIsolatedV5,createIsolatedV6} from "../src/rules/engine.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {resolveProfile,options,scenarios,v4Scenarios} from "../src/profiles.js";
import {renderMap} from "../src/map.js";
import {mission} from "../src/mission.js";
import {seeded} from "./scenario.js";
import {colors} from "../src/art.js";

installSpatial(spatial);
const crew=colors.map((color,id)=>({color,name:"Pilot"+id}));
for(const scenario of [null,...scenarios])test((scenario?.name??"Base")+" mission and station graphics match every supported setup",()=>{
  const gameType=scenario?"frontier":"base",scenarioId=scenario?.id;
  for(const seats of [3,4,5,6])for(const mode of options(gameType,seats,scenarioId)){
    const v=project(create({gameType,seats,mode,...(scenario?{scenarioId,mapRevision:2025}:{})},seeded(348)),0);
    const data=mission(v);
    assert.equal(data.title,(scenario?"Frontier · ":"")+resolveProfile(v.config).label);
    assert.ok(data.objective.includes((v.goal??10)+" VP"));
    const body=data.rows.flat().join(" ");
    assert.equal(body.includes("Paired turns"),seats>4);
    assert.equal(body.includes("New territory"),!!v.bonusValue);
    if(v.research){
      assert.match(body,/No Longest route/);
      assert.match(data.objective,/five stations.*Research data/);
    }
    if(v.fleet){
      assert.match(body,/No route or army awards/);
      assert.match(data.objective,/Reclaim your outpost and reach 10 VP/);
    }
    if(v.projects)assert.match(data.objective,/level 4 or reach 10 VP.*strictly higher/);
    if(!scenario)assert.doesNotMatch(body,/Rover|hub|Frontier|Project/);
    const map={};
    renderMap(map,v,crew,"","",0);
    const labels=[...map.innerHTML.matchAll(/<circle pointer-events="all" class="rate"[^>]+\/>/g)];
    assert.equal(labels.length,v.stations.length);
    assert.doesNotMatch(map.innerHTML,/<rect[^>]+class="rate"|>2:1<|NaN/);
    assert.equal((map.innerHTML.match(/>3:1<\/text>/g)||[]).length,v.stations.filter(x=>x.resource==="any").length+
      Object.values(v.expedition?.rewards??{}).filter(x=>x.resource==="any").length);
  }
});

import {prosperityScenarios} from "../src/prosperity-profiles.js";
import {discoveryScenarios} from "../src/discovery-profiles.js";
import {usesProgress} from "../src/v4-profiles.js";
test("Mission instructions contain only the relevant former building-cost footer rules",()=>{
 const configs=[];
 for(const gameType of ["base","frontier","ascendancy","dominion","prosperity","discovery"]){
   const specs=gameType==="base"||gameType==="ascendancy"?[null]:
     gameType==="frontier"?[...scenarios.map(x=>({...x,mapRevision:2025,legacy:true})),...v4Scenarios.filter(x=>x.gameType==="frontier")]:
     gameType==="dominion"?v4Scenarios.filter(x=>x.gameType==="dominion"):
     gameType==="prosperity"?prosperityScenarios:discoveryScenarios;
   for(const spec of specs)for(const seats of [3,4,5,6].filter(n=>!spec?.maxSeats||n<=spec.maxSeats))for(const mode of options(gameType,seats,spec?.id)){
     const config={gameType,seats,mode,...(gameType==="ascendancy"?{rulesetVersion:1}:{}),...(spec?{scenarioId:spec.id,mapRevision:spec.mapRevision,rulesetVersion:1}:{})};
     configs.push({gameType,spec,config});
   }
 }
 assert.equal(configs.length,174);
 for(const {gameType,spec,config} of configs){
   const draw=seeded(94);
   const state=gameType==="discovery"?createIsolatedV6(config,draw):gameType==="prosperity"?createIsolatedV5(config,draw):spec&&!spec.legacy?createIsolatedV4(config,draw):create(config,draw);
   const view=project(state,0),text=mission(view).rows.flat().join(" ");
   const occupation=spec?.id==="marauder-invasion";
   const ordinary=gameType!=="discovery"&&!usesProgress(state)&&!occupation;
   assert.equal((text.match(/Play one development card per turn/g)??[]).length,ordinary?1:0,config.scenarioId??gameType);
   assert.equal((text.match(/VP cards count automatically/g)??[]).length,ordinary?1:0);
   assert.equal(text.includes("Development cards resolve immediately when purchased."),occupation);
   if(gameType==="discovery"){
     assert.equal((text.match(/Exchange three identical resources/g)??[]).length,1);
     assert.equal((text.match(/Spend two Credits for one resource/g)??[]).length,1);
     assert.equal((text.match(/Exchange License permits/g)??[]).length,spec.capabilities.innovation?1:0);
   }
 }
});
