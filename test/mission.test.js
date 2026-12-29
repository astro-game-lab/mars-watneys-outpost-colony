import test from "node:test";
import assert from "node:assert/strict";
import {create,project} from "../src/rules/engine.js";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {resolveProfile,options,scenarios} from "../src/profiles.js";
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
