import test from "node:test";
import assert from "node:assert/strict";
import {create,step,legal,project,replay} from "../src/rules/engine.js";
import {installSpatial,geometry} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {boardFor} from "../src/rules/world.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const config={gameType:"frontier",scenarioId:"lost-expedition",seats:3,mode:"fixed",mapRevision:2025};
const send=(s,action)=>step(s,{id:"c"+s.revision,version:2,revision:s.revision,actor:0,action},seeded(17));
const setup=(seats=3)=>{
  const s=create({...config,seats},seeded(53));
  s.phase="action";s.active=0;s.turn=7;
  for(const k of ["P","O","F","M"]){s.players[0].hand[k]=4;s.bank[k]-=4;}
  return s;
};
function approach(s,kind){
  const g=geometry(s);
  for(const [edge,r] of Object.entries(s.expedition.rewards)){
    if(r.kind!==kind)continue;
    for(const v of g.edges[edge].ends){
      const path=g.incident[v].find(k=>k!==edge&&g.edges[k].tiles.some(t=>g.regions["."].includes(t))&&!g.edges[k].tiles.includes(s.travel));
      if(!path)continue;
      s.rovers[path]=0;
      assert.ok(legal(s,0).some(a=>a.type==="rover"&&a.edge===edge));
      return edge;
    }
  }
  throw Error("No legal approach");
}
test("all reward frame edges reachable, no reward identities or deck order in views",()=>{
  for(const seats of [3,4,5,6]){
    const s=create({...config,seats},seeded(5)),g=geometry(s);
    assert.deepEqual(s,replay(s));
    assert.equal(s.deck.length+Object.keys(s.rewardCards).length,boardFor(seats).deck.length);
    const links=s.expedition.sides;
    assert.equal(links.length,seats<5?18:24);
    const seen=new Set(g.initial);
    for(const v of seen)for(const edge of g.incident[v]){
      if(links.includes(edge)||g.edges[edge].tiles.some(k=>g.regions["."].includes(k)))
        for(const end of g.edges[edge].ends)seen.add(end);
    }
    for(const k of links){
      assert.equal(g.edges[k].tiles.length,1);
      assert.ok(g.edges[k].ends.every(v=>seen.has(v)));
    }
    const altered=structuredClone(s);
    for(const edge of Object.keys(s.rewardCards))altered.rewardCards[edge]="sentinel";
    for(const viewer of [null,0,1])assert.deepEqual(project(s,viewer),project(altered,viewer));
    s.phase="pirate";
    for(const a of legal(s,0).filter(a=>a.piece==="land"))assert.ok(s.tiles.find(t=>t.id===a.tile).number);
  }
});
test("claim by movement once, immutable source, stale and repeated claims rejected or empty",()=>{
  const s=setup(),edge=approach(s,"point"),g=geometry(s);
  const origin=Object.keys(g.edges).find(k=>g.edges[k].tiles.some(t=>g.regions["."].includes(t))&&
    !g.edges[k].tiles.includes(s.travel)&&!g.edges[k].ends.some(v=>g.incident[v].some(e=>s.rovers[e]===0||e===edge)));
  s.rovers[origin]=0;
  const cmd={type:"moveRover",from:origin,edge};
  const after=send(s,cmd);
  assert.equal(after.expedition.points[0],1);
  assert.equal(s.expedition.points[0],0);
  assert.equal(after.expedition.rewards[edge],undefined);
  assert.throws(()=>send(after,cmd));
  assert.throws(()=>step(after,{id:"c0",version:2,actor:0,revision:0,action:cmd}));
  delete after.rovers[edge];
  assert.equal(send(after,{type:"rover",edge}).expedition.points[0],1);
});
test("recovered cards have purchase timing, privacy and immediate hidden-point victory",()=>{
  const s=setup(),edge=approach(s,"card");
  s.rewardCards[edge]="guardian";
  const result=send(s,{type:"rover",edge});
  assert.equal(result.rewardCards[edge],undefined);
  assert.deepEqual(project(result,0).players[0].cards,[{kind:"guardian",turn:7}]);
  assert.equal(project(result,1).players[0].cards,undefined);
  assert.equal(legal(result,0).some(a=>a.type==="guardian"),false);
  result.turn++;
  assert.ok(legal(result,0).some(a=>a.type==="guardian"));
  s.rewardCards[edge]="point";
  for(const [j,v] of geometry(s).initial.slice(0,8).entries())s.buildings[v]={owner:0,kind:j<4?"base":"habitat"};
  const win=send(s,{type:"rover",edge});
  assert.equal(win.winner,0);
  assert.equal(win.players[0].points,13);
});
test("deferred recovery waits for a real coastal build, enforces spacing and grants immediate exchange",()=>{
  let s=setup(6);
  const edge=approach(s,"station"),g=geometry(s);
  const resource=s.expedition.rewards[edge].resource;
  s=send(s,{type:"rover",edge});
  assert.equal(s.phase,"action");
  assert.deepEqual(s.expedition.pending[0],[resource]);
  const v=g.initial.find(v=>g.incident[v].some(e=>g.edges[e].tiles.some(t=>g.regions["."].includes(t))));
  s.roads[g.incident[v].find(e=>g.edges[e].tiles.some(t=>!g.regions["."].includes(t)))]=0;
  s=send(s,{type:"habitat",vertex:v});
  assert.equal(s.phase,"recover");
  assert.deepEqual(legal(s,1),[]);
  assert.throws(()=>send(s,{type:"end"}));
  const cmd=legal(s,0)[0];
  assert.ok(g.edges[cmd.edge].ends.includes(v));
  assert.throws(()=>send(s,{...cmd,edge}));
  s.expedition.pending[0].push("any");
  s=send(s,cmd);
  assert.equal(s.phase,"action");
  assert.deepEqual(s.expedition.pending[0],["any"]);
  assert.equal(s.stations.length,1);
  if(resource!=="any")s.players[0].hand[resource]=3;
  assert.ok(legal(s,0).some(a=>a.type==="exchange"&&a.rate===(resource==="any"?3:2)));
});
