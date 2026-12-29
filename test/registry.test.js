import test from "node:test";
import assert from "node:assert/strict";
import { topology, smallRows, largeRows, compileSlots } from "../src/board.js";
import { resolveProfile, scenarios, options, compileBoard, assignPools } from "../src/profiles.js";
import { boardFor } from "../src/rules/world.js";

test("legacy and explicit Base share all eight immutable profiles", () => {
  for (const seats of [3,4,5,6]) for (const mode of ["fixed","variable"]) {
    const input = Object.freeze({ seats, mode });
    const p = resolveProfile(input);
    assert.equal(p, resolveProfile({ ...input, gameType:"base", fair:true }));
    assert.equal(p.board, boardFor(seats));
    assert.equal(p.placement.automatic, mode === "fixed");
    assert.throws(() => p.board.graph.tiles.push(null));
    assert.deepEqual(Object.keys(input), ["seats","mode"]);
  }
});

test("all Frontier metadata combinations separate layout from start order", () => {
  assert.equal(new Set(scenarios.map(s => s.id)).size, 9);
  for (const [i,s] of scenarios.entries()) for (const seats of [3,4,5,6]) {
    const expected = i === 8 || (i === 0 && seats >= 5) ? ["variable"]
      : seats >= 5 || i === 6 ? ["fixed"] : ["fixed","variable"];
    assert.deepEqual(options("frontier",seats,s.id), expected);
    for (const mode of ["fixed","variable"]) {
      const input = {gameType:"frontier", scenarioId:s.id, seats, mode};
      if (!expected.includes(mode)) { assert.throws(() => resolveProfile(input)); continue; }
      const p = resolveProfile(input);
      assert.equal(p.board.ready, false);
      assert.equal(p.placement.automatic,false);
      assert.equal(p.placement.order.length,i === 5 ? 3 : 2);
      assert.equal(p.placement.preplaced,i === 6 ? 1 : 0);
      assert.deepEqual(p.placement.order[1],p.placement.order[0].toReversed());
      assert.throws(() => p.placement.order[0].pop());
      assert.equal(resolveProfile({...input,profileId:p.profileId}),p);
    }
  }
});

test("reject unknown types, revisions and invalid configurations", () => {
  for (const bad of [{seats:7},{seats:"3"},{fair:1},{mode:"preset"},
    {gameType:"frontier"},{gameType:"unknown"},{scenarioId:"territories"},
    {gameType:"frontier",scenarioId:"missing"},{profileId:"x"},{rulesetVersion:2}])
    assert.throws(() => resolveProfile({seats:3,mode:"fixed",...bad}));
});

test("explicit slots preserve both Base lattices and incidence order", () => {
  for (const rows of [smallRows,largeRows]) {
    const g = topology(rows);
    const a = compileSlots(g.tiles.map(t => [t.x,t.y/3]),Math.floor(rows[0]/2));
    assert.deepEqual(a,g);
  }
  for (const bad of [[],[[0,0],[0,0]],[[0,0],[0,1]],[[1.5,0]]])
    assert.throws(() => compileSlots(bad));
});

const cells = [[-2,0],[-1,-1],[1,-1],[2,0],[1,1],[-1,1],[10,0]]
  .map((slot,i) => ({slot,region:i<3?"west":"east",kind:i===3?"open":i===4?"unknown":"land"}));
const spec = {cells,starts:["west"]};
test("irregular mask, hole, disconnected island, adjacency, bounds and exclusions", () => {
  const g = compileBoard(spec);
  assert.equal(g.boundaries.length,3);
  assert.equal(new Set(g.perimeter).size,g.perimeter.length);
  assert.deepEqual(g.bounds,{x:[-3,11],y:[-5,5]});
  for (const t of g.tiles) for (const [i,id] of t.sides.entries()) {
    const e = g.edges[id];
    assert.ok(e.tiles.includes(t.id));
    for (const end of e.ends) assert.ok(g.incident[end].includes(id));
    assert.equal(t.neighbors[i],e.tiles.find(k => k !== t.id) ?? null);
  }
  const v = g.initial[0];
  assert.ok(!compileBoard({...spec,exclude:[v]}).initial.includes(v));
  assert.throws(() => g.tiles[0].neighbors.pop());
  assert.throws(() => compileBoard({...spec,starts:["missing"]}));
});

test("marker references and station conflicts validated before use", () => {
  const g = compileBoard(spec);
  const station = {id:"a",type:"station",target:"edge",at:g.tiles[6].sides[0],rate:2};
  const markers = [station,{id:"b",type:"site",target:"vertex",at:g.initial[0]},
    {id:"c",type:"origin",target:"tile",at:g.tiles[3].id}];
  const board = compileBoard({...spec,markers});
  station.rate = 3;
  assert.equal(board.markers[0].rate,2);
  for (const bad of [{at:"missing"},{target:"tile"},{rate:4},{at:g.tiles[0].sides[0]}])
    assert.throws(() => compileBoard({...spec,markers:[{...station,...bad}]}));
  assert.throws(() => compileBoard({...spec,markers:[station,{...station,id:"d"}]}));
});

test("256 deterministic pool seeds preserve slots and multisets", () => {
  const g = compileBoard(spec);
  const pool = {slots:g.regions.west,values:[3,4,8]};
  const run = seed => assignPools(g,[pool],n => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)%n));
  for (let seed=0;seed<256;seed++) {
    const out = run(seed);
    assert.deepEqual(run(seed),out);
    assert.deepEqual(Object.values(out).sort(),[3,4,8]);
    assert.deepEqual(Object.keys(out),pool.slots);
  }
  assert.throws(() => assignPools(g,[pool,pool],()=>0));
  assert.throws(() => assignPools(g,[pool],n=>n));
  assert.throws(() => assignPools(g,[{...pool,values:[]}],()=>0));
});
