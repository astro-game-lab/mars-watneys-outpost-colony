import test from "node:test";
import assert from "node:assert/strict";
import {options,scenarios,resolveProfile} from "../src/profiles.js";
import {spatial} from "../src/spatial.js";
import {installSpatial,geometry} from "../src/rules/frontier.js";
import {create,project,replay} from "../src/rules/engine.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const footprints={B4:[14],B5:[19],E4:[30],B6:[4,4,6,6],B7:[4,4,7,8],E5:[5,5,5,5,6,6],
  B8:[7,7],B9:[7,10],E6:[12,12],B10:[14],B11:[17],E7:[21],B12:[18],E8:[29],
  B14:[10,10],E9:[13,13],B17:[17],E10:[24],B19:[25],E11:[35]};
const sorted=x=>x.toSorted((a,b)=>a-b);
function verify(config,i,seed){
  const {board:b,placement}=resolveProfile(config);
  const m=spatial(config,seed);
  const {graph:g,assignment:a,source:key}=m;
  const markers=k=>g.markers.filter(r=>r.type===k);
  assert.ok(Object.isFrozen(m)&&Object.isFrozen(g)&&Object.isFrozen(a[0]));
  const width=(b.size-7)/7;
  assert.deepEqual([0,1,2,3,4,5,6].map(n=>a.filter(t=>+t.location[0]===n).length),
    [0,1,2,1,2,1,0].map(d=>width+d));
  assert.deepEqual(a.map(t=>t.resource).filter(r=>r!=="unknown").sort(),b.visible.terrain.toSorted());
  assert.deepEqual(sorted(a.map(t=>t.number).filter(Boolean).concat(markers("research").map(m=>m.number))),sorted(b.visible.numbers));
  assert.equal(a.filter(t=>t.resource==="unknown").length,b.concealed?.terrain.length??0);
  if(i!==9)assert.deepEqual(sorted(m.starts.map(r=>g.regions[r].length)),footprints[key]);
  const ports=markers(i===5?"station-reward":"station");
  assert.deepEqual(sorted(m.pendingStations?.rates??ports.map(p=>p.rate)),sorted(b.stationRates));
  assert.equal(new Set(ports.flatMap(p=>g.edges[p.at].ends)).size,ports.length*2);
  const placements=new Set();
  for(const v of g.initial)if(g.incident[v].every(e=>g.edges[e].ends.every(w=>!placements.has(w))))placements.add(v);
  assert.ok(placements.size>=config.seats*placement.rounds);
  const byID=Object.fromEntries(a.map(t=>[t.id,t]));
  const land=markers("land-threat")[0]?.at,travel=markers("travel-threat")[0]?.at;
  if(i!==7)assert.ok(land==="frame"||byID[land].resource!=="open");
  if(i!==8)assert.ok(travel==="frame"||byID[travel].resource==="open");
  if(i===9)assert.ok(land==="frame"&&travel==="frame"&&m.pendingStations.sites.length>=b.stationRates.length);
  if(i===5){
    assert.equal(markers("point-reward").length,b.specials.edgePoints);
    assert.equal(markers("card-reward").length,b.specials.edgeCards);
    assert.equal(new Set(g.markers.filter(m=>m.target==="edge").map(m=>m.at)).size,b.specials.edgePoints+b.specials.edgeCards+ports.length);
  }
  if(i===6)assert.equal(markers("research").length,b.specials.researchSites);
  if(i===7){
    for(const kind of ["rover","start","beach","outpost"])assert.equal(markers(kind).length,config.seats);
    for(const m of markers("rover"))assert.ok(g.edges[m.at].ends.includes(markers("start").find(x=>x.color===m.color).at));
    const path=markers("convoy");
    assert.equal(path[0].at,travel);
    assert.equal(path.filter(m=>m.skip).length,Number(config.seats>4));
    for(const m of path){
      assert.equal(byID[m.at].resource,"open");
      assert.ok(g.tiles.find(t=>t.id===m.at).neighbors.includes(path[(m.order+1)%path.length].at));
    }
  }
  if(i===8){
    assert.equal(markers("wall").length,5);
    assert.equal(markers("excluded").length,config.seats>4?8:4);
    for(const m of g.markers.filter(m=>m.target==="vertex"))assert.ok(!g.initial.includes(m.at));
  }
  if(config.mode==="variable")for(const t of g.tiles){
    const {resource,number,restricted}=byID[t.id];
    if(i===2&&["P","O"].includes(resource))assert.ok(![2,3,11,12].includes(number));
    if(i===5&&restricted)assert.ok(![5,6,8,9].includes(number));
    if(![6,8].includes(number))continue;
    if([1,4,9].includes(i))assert.ok(t.neighbors.every(n=>![6,8].includes(byID[n]?.number)));
    if(i===4)assert.notEqual(resource,"hub");
    if(i===8)assert.ok(!restricted);
  }
}
for(const [index,{id:scenarioId}] of scenarios.entries())test("2025 spatial data "+scenarioId,()=>{
  for(const seats of [3,4,5,6])for(const mode of options("frontier",seats,scenarioId)){
    const config={gameType:"frontier",scenarioId,seats,mode,mapRevision:2025};
    assert.deepEqual(spatial(config,38),spatial(config,38));
    for(let j=0;j<(mode==="variable"?40:3);j++)verify(config,index+1,j*1789);
    {
      const s=create(config,seeded(7));
      assert.equal(s.config.mapRevision,2025);
      assert.deepEqual(geometry(project(s,0)).tiles,spatial(config,s.layout).graph.tiles);
      assert.deepEqual(replay(s),s);
      assert.throws(()=>create({...config,mapRevision:2024}));
    }
  }
});
