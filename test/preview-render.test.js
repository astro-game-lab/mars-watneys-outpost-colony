import test from "node:test";
import assert from "node:assert/strict";
import { create,project } from "../src/rules/engine.js";
import { options, scenarios } from "../src/profiles.js";
import { renderMap } from "../src/map.js";
import { colors } from "../src/art.js";
import { seeded } from "./scenario.js";

const crew=colors.map((color,id)=>({color,name:"Pilot"+id}));
test("Frontier projection draws each site once across all supported layout choices",()=>{
  let count=0;
  for(const i of [0,1,2,3,8])for(const seats of [3,4,5,6]){
    const scenarioId=scenarios[i].id;
    for(const mode of options("frontier",seats,scenarioId)){
      const s=project(create({gameType:"frontier",scenarioId,seats,mode,fair:true},seeded(9)),0);
      const map={};
      renderMap(map,s,crew,"","",0);
      assert.doesNotMatch(map.innerHTML,/NaN|undefined/);
      const ids=Array.from(map.innerHTML.matchAll(/data-id="([^"]+)"/g),m=>m[1]);
      assert.equal(new Set(ids).size,ids.length);
      assert.equal(map.innerHTML.match(/class="terrain"/g).length,s.tiles.length);
      assert.equal((map.innerHTML.match(/class="station-art"/g)||[]).length,s.stations.length);
      assert.equal((map.innerHTML.match(/fill="white" fill-opacity="\.5"/g)||[]).length,s.tiles.filter(t=>t.resource==="unknown").length);
      count++;
    }
  }
  assert.equal(count,28);
});
test("Only newly disclosed fog animates, even if several sites stay unknown",()=>{
  const s=project(create({gameType:"frontier",scenarioId:"into-the-unknown",seats:4,mode:"fixed",fair:true},seeded(8)),0);
  const map={};
  renderMap(map,s,crew,"","",0);
  const next=structuredClone(s);
  next.revision++;
  renderMap(map,next,crew,"","",0);
  assert.doesNotMatch(map.innerHTML,/fog-reveal/);
  // Synthetic view transition only. Engine discovery is covered separately.
  next.tiles.find(t=>t.resource==="unknown").resource="open";
  next.revision++;
  renderMap(map,next,crew,"","",0);
  assert.equal(map.innerHTML.match(/fog-reveal/g).length,1);
});

test("Unknown chits cannot affect visual or accessible output",()=>{
 const s=project(create({gameType:"frontier",scenarioId:"into-the-unknown",seats:4,mode:"fixed"},seeded(5)),0);
 const draw=()=>{const map={};renderMap(map,s,crew,"","",0);return map.innerHTML};
 const before=draw();
 for(const t of s.tiles)if(t.resource==="unknown")t.number=8;
 assert.equal(draw(),before);
});
