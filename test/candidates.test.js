import {test} from "node:test";
import assert from "node:assert/strict";
import {candidate} from "../src/candidates.js";
import {options,scenarios,resolveProfile} from "../src/profiles.js";

function connected(g,ids) {
  assert.ok(ids.length);
  const subset=new Set(ids), seen=new Set([ids[0]]);
  for(const id of seen) for(const n of g.tiles.find(t=>t.id===id).neighbors)
    if(subset.has(n)) seen.add(n);
  assert.equal(seen.size,ids.length);
}
function verify(config,seed,index){
  const p=resolveProfile(config), b=p.board;
  const result=candidate(config,seed);
  const {graph:g,assignment:a,privatePools,pendingStations}=result;
  assert.ok(Object.isFrozen(g));
  assert.equal(g.tiles.length,b.size);
  connected(g,g.tiles.map(t=>t.id));
  const tiles=new Map(g.tiles.map(t=>[t.id,t]));
  const key=k=>g.markers.filter(m=>m.type===k);
  const sites=key("research");
  assert.deepEqual(a.map(c=>c.resource).filter(x=>x!=="unknown").sort(),b.visible.terrain.toSorted());
  assert.deepEqual(a.map(c=>c.number).filter(Boolean).concat(sites.map(m=>m.number)).sort(),
    b.visible.numbers.toSorted());
  assert.equal(a.filter(t=>t.resource==="unknown").length,b.concealed?.terrain.length??0);
  if(privatePools){
    assert.deepEqual(privatePools.terrain.toSorted(),b.concealed.terrain.toSorted());
    assert.deepEqual(privatePools.numbers.toSorted(),b.concealed.numbers.toSorted());
  }
  const starts=new Set();
  for(const v of g.initial){
    assert.ok(g.vertices[v].tiles.some(id=>{
      const t=tiles.get(id);
      return !["open","unknown"].includes(t.kind) &&
        ([2,9].includes(index)||t.region==="A"||([3,6].includes(index)&&t.region==="B"));
    }));
    if(g.incident[v].every(k=>g.edges[k].ends.every(u=>!starts.has(u)))) starts.add(v);
  }
  assert.ok(starts.size>=p.seats*p.placement.rounds);
  assert.equal(new Set(g.markers.map(m=>m.at)).size,g.markers.length);
  for(const m of g.markers) assert.ok(m.target==="tile"?tiles.has(m.at):
    m.target==="edge"?g.edges[m.at]:g.vertices[m.at]);
  const rates=pendingStations?.rates??key("station").map(s=>s.rate);
  assert.deepEqual(rates.toSorted(),b.stationRates.toSorted());
  const stationed=new Set();
  for(const m of key("station")){
    const e=g.edges[m.at];
    if(index===5) assert.ok(e.tiles.some(k=>tiles.get(k).kind==="open"));
    assert.equal(e.tiles.filter(k=>!["open","unknown"].includes(tiles.get(k).kind)).length,1);
    for(const v of e.ends){ assert.ok(!stationed.has(v)); stationed.add(v); }
  }
  for(const t of g.tiles){
    const c=a.find(c=>c.id===t.id);
    if(["open","unknown","barren"].includes(t.kind)) assert.equal(c.number,null);
    if(t.kind==="hub") assert.ok(![6,8].includes(c.number));
    if(index!==3 && [6,8].includes(c.number))
      for(const n of t.neighbors) assert.ok(![6,8].includes(a.find(c=>c.id===n)?.number));
    if(index===2 && p.seats<=4 && ["P","O"].includes(c.resource)) assert.ok(![2,3,11,12].includes(c.number));
    if(c.restricted) assert.ok(![5,6,8,9].includes(c.number));
    if(index===2 && t.kind==="land") for(const n of t.neighbors)
      if(tiles.get(n)?.kind==="land") assert.equal(tiles.get(n).region,t.region);
  }
  for(const [zone,ids] of Object.entries(g.regions))
    if(![".","open"].includes(zone)) connected(g,ids);
  if(index===2) assert.equal(Object.keys(g.regions).length,p.seats>4?7:5);
  if((index===2||index===3)&&p.seats>4){
    const origin=a.find(c=>c.id===key("land-threat")[0].at);
    assert.equal(origin.number,12);
    assert.equal(origin.resource,index===2?"O":"F");
  }
  if(index===3) assert.ok(g.regions["?"].some(id=>tiles.get(id).neighbors.some(n=>tiles.get(n)?.kind==="open")));
  if(index===4) assert.equal(g.regions.X.length,p.seats>4?5:3);
  if(index===5){
    assert.equal(key("edge-point").length,b.specials.edgePoints);
    assert.equal(key("edge-card").length,b.specials.edgeCards);
    for(const m of [...key("edge-card"),...key("edge-point")])
      assert.ok(g.edges[m.at].tiles.some(id=>tiles.get(id).kind==="open"));
  }
  if(index===6){
    assert.equal(sites.length,b.specials.researchSites);
    assert.ok(sites.every(m=>m.supply===5 && !g.initial.includes(m.at)));
  }
  if(index===7){
    for(const type of ["outpost","preplaced","rover","beach"])
      assert.equal(key(type).length,p.seats);
    assert.equal(key("convoy").filter(m=>m.skip).length,p.seats>4?1:0);
    for(const m of key("convoy")){
      const t=tiles.get(m.at);
      assert.equal(t.kind,"open");
      assert.ok(t.neighbors.includes(m.next));
    }
    for(const m of key("preplaced")){
      assert.ok(!g.initial.includes(m.at));
      assert.ok(g.edges[key("rover").find(r=>r.seat===m.seat).at].ends.includes(m.at));
    }
  }
  if(index===8){
    assert.equal(key("beacon").length,p.seats>4?2:0);
    for(const m of [...key("bridge"),...key("shield"),...key("beacon")])
      assert.ok(!g.initial.includes(m.at));
  }
  if(index===9) assert.ok(pendingStations.sites.length>=rates.length);
  return result;
}
for(const [j,s] of scenarios.entries()) test("candidate "+s.id,()=>{
  for(const seats of [3,4,5,6]) for(const mode of options("frontier",seats,s.id)){
    const c={gameType:"frontier",scenarioId:s.id,seats,mode};
    const base=verify(c,0,j+1);
    assert.deepEqual(candidate(c,0),base);
    for(let seed=1;seed<32;seed++){
      const next=verify(c,seed,j+1);
      if(mode==="fixed") assert.deepEqual(next.assignment,base.assignment);
      if(mode==="variable") assert.notDeepEqual(next.assignment,base.assignment);
    }
  }
});
