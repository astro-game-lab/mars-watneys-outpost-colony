import test from "node:test";
import assert from "node:assert/strict";
import {stock,stockView,deal,release,excess} from "../src/rules/card-stock.js";
import {seeded} from "./scenario.js";

const fixture=[{key:"sample",pile:"first",copies:6},
  {key:"second",pile:"other",copies:1,publicAward:true}];
test("deterministic private card ownership, recycling and public awards",()=>{
  const s=stock(fixture,3,seeded(11));
  assert.deepEqual(stock(fixture,3,seeded(11)),s);
  assert.throws(()=>stock([...fixture,fixture[0]],3,seeded(11)));
  for(const actor of [1,2,2,1,2,2])assert.ok(deal(s,actor,"first"));
  assert.equal(deal(s,0,"first"),false);
  assert.ok(deal(s,2,"other"));
  const id=stockView(s,1)[1].hand[0].id;
  const before=structuredClone(s);
  assert.deepEqual(stockView(s,1)[2],{held:4,awards:["second"]});
  assert.ok(!JSON.stringify(stockView(s)).includes(id));
  assert.throws(()=>release(s,0,id));
  assert.throws(()=>release(s,2,"second:0"));
  assert.deepEqual(s,before);
  assert.deepEqual(excess(s,2,1),[{actor:1,n:1}]);
  assert.deepEqual(excess(s,2,1,true),[{actor:2,n:3},{actor:1,n:1}]);
  release(s,1,id);
  assert.throws(()=>release(s,1,id));
  assert.ok(deal(s,0,"first"));
  assert.equal(stockView(s,0)[0].hand[0].id,id);
  const restored=JSON.parse(JSON.stringify(s));
  assert.deepEqual(restored,s);
  assert.deepEqual(restored.players.flatMap(p=>[...p.privateIds,...p.awards]).sort(),
    Object.keys(s.cards).sort());
});
