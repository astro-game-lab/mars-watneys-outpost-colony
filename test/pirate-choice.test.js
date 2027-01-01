import test from "node:test";
import assert from "node:assert/strict";
import {installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {dualPirateChoice,pirateMoveActions,renderMap} from "../src/map.js";
import {colors} from "../src/art.js";
import {pirateFixture} from "./pirate-ui-fixtures.js";
installSpatial(spatial);
const crew=colors.slice(0,3).map((color,id)=>({color,name:"Pilot"+id}));
const highlighted=(view,mode="")=>{
  const map={querySelector:()=>({setAttribute(){}}),querySelectorAll:()=>[]};renderMap(map,view,crew,"","",0,mode);
  return [...map.innerHTML.matchAll(/<polygon[^>]*data-id="([^"]+)"[^>]*class="legal[^"]*"[^>]*>/g)].map(m=>m[1]).sort();
};
const tiles=actions=>[...new Set(actions.filter(a=>a.tile&&a.tile!=="frame").map(a=>a.tile))].sort();
test("single-pirate scenarios expose the legal tile choices immediately",()=>{
  for(const kind of ["base","ascendancy","survey","projects","deep"]){
    const {view}=pirateFixture(kind);
    assert.equal(dualPirateChoice(view),false,kind);
    assert.deepEqual(pirateMoveActions(view),view.actions,kind);
    assert.ok(tiles(view.actions).length,kind);
    assert.deepEqual(highlighted(view),tiles(view.actions),kind);
  }
});
test("dual scenarios require a choice, then highlight only that exact pirate's legal tiles",()=>{
  for(const kind of ["frontier","science","dominion","territorial"]){
    const {view}=pirateFixture(kind);
    assert.equal(dualPirateChoice(view),true,kind);
    assert.deepEqual(pirateMoveActions(view),[],kind);
    assert.deepEqual(highlighted(view),[],kind);
    for(const piece of ["land","travel"]){
      const expected=view.actions.filter(a=>a.piece===piece);
      assert.ok(expected.length,kind);
      assert.deepEqual(pirateMoveActions(view,piece),expected,kind);
      assert.deepEqual(highlighted(view,"piece-"+piece),tiles(expected),kind);
    }
    assert.ok(pirateMoveActions(view,"travel").some(a=>a.tile==="frame"),kind);
    assert.ok(!pirateMoveActions(view,"land").some(a=>a.tile==="frame"),kind);
  }
});
test("Fair theft restriction cannot illuminate or select an unavailable pirate",()=>{
  const {view}=pirateFixture("frontier",{fair:true});
  assert.ok(view.actions.length&&view.actions.every(a=>a.piece==="travel"));
  assert.ok(dualPirateChoice(view));
  assert.deepEqual(pirateMoveActions(view,"land"),[]);
  assert.deepEqual(highlighted(view,"piece-land"),[]);
  assert.deepEqual(highlighted(view,"piece-travel"),tiles(view.actions));
});
test("Pirate Territory convoy remains immediate victim-only interaction",()=>{
  const {view}=pirateFixture("fleet");
  assert.equal(dualPirateChoice(view),false);
  assert.ok(view.actions.some(a=>a.victim===null));
  assert.ok(view.actions.every(a=>!a.tile&&!a.piece));
});
