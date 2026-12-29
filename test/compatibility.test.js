import {validBundle, move} from "../src/rules/actions.js";
import {quote} from "../src/rules/exchange.js";
import test from "node:test";
import assert from "node:assert/strict";
import {ledgerFor, activeVersion, options, resolveProfile, rulesFor} from "../src/profiles.js";
import {create, replay, step} from "../src/rules/engine.js";
import {structureLabel, costs, boardFor} from "../src/rules/world.js";
import {projects} from "../src/rules/projects.js";
import {mission} from "../src/mission.js";

test("mode names and structure tiers are independent of wire keys",()=>{
  assert.equal(structureLabel({kind:"habitat"}),"Habitat");
  assert.equal(structureLabel({kind:"base"}),"Outpost");
  assert.equal(structureLabel({kind:"base",baseTrack:"research"}),"Base");
  assert.deepEqual(costs.base,{F:2,W:3});
  const guide=mission(create({mode:"fixed"},()=>0));
  assert.equal(guide.title,"Base");
  assert.match(guide.rows.flat().join(" "),/Outpost/);
  assert.doesNotMatch([...guide.rows.flat(),...projects.map(p=>p.need)].join(" "),/\bBases?\b/);
});

test("standalone version 3 profiles require a pinned ruleset and cannot enter legacy replay",()=>{
  assert.equal(activeVersion({}),1);
  assert.equal(activeVersion({gameType:"frontier"}),2);
  const gameType="ascendancy";
  for(const seats of [3,4,5,6])for(const mode of options(gameType,seats)){
    const input={gameType,seats,mode};
    const p=resolveProfile(input);
    assert.equal(p.profileId,[gameType,seats,mode,"v1"].join("/"));
    assert.equal(p.board,boardFor(seats));
    assert.equal(p.placement.automatic,false);
    assert.ok(Object.isFrozen(p.placement.order[0]));
    assert.equal(rulesFor(p).version,3);
    assert.equal(activeVersion(p),3);
    assert.throws(()=>create(input));
    for(const extra of [{scenarioId:"territories"},{mapRevision:2025},{profileId:"base"},{rulesetVersion:2}])
      assert.throws(()=>resolveProfile({...input,...extra}));
  }
  for(const gameType of ["__proto__","toString",null,[],false])assert.throws(()=>rulesFor({gameType}));
  const s=create({seats:3},()=>0);
  for(const version of [2,3,4]){
    assert.throws(()=>replay({...s,version}));
    assert.throws(()=>step(s,{version,id:"test",revision:0,actor:0,action:{type:"start"}}));
  }
});

test("profile hand keys stay isolated and supply limits are immutable",()=>{
  for(const seats of [3,4,5,6]){
    const config={seats,mode:"fixed"};
    const legacy=ledgerFor(config);
    assert.equal(legacy.keys.join(""),"PMOFW");
    const next=ledgerFor({...config,gameType:"ascendancy"});
    assert.equal(next.keys.length,8);
    assert.deepEqual(next.keys.slice(0,5),legacy.keys);
    for(const k of legacy.keys)assert.equal(next.caps[k],seats>4?24:19);
    for(const k of next.keys.slice(5))assert.equal(next.caps[k],seats>4?18:12);
    assert.throws(()=>next.caps.P=0);
    assert.throws(()=>next.keys.push("bad"));
  }
});

test("ledger-aware exchanges validate both sides before mutation",()=>{
  const ledger=ledgerFor({gameType:"ascendancy",mode:"variable",seats:5});
  const supply={...ledger.caps}, hand=Object.fromEntries(ledger.keys.map(k=>[k,0]));
  move(supply,hand,{lifeSupport:4,P:3},5,ledger);
  for(const bad of [{P:1,lifeSupport:5},{P:1,fuel:-1},{P:1.5},{lifeSupport:19},{unknown:1},{}]){
    const before=structuredClone([supply,hand]);
    assert.throws(()=>move(hand,supply,bad,5,ledger));
    assert.deepEqual([supply,hand],before);
  }
  assert.equal(validBundle({fuel:1},5),false);
  const unit={type:"exchange",give:"lifeSupport",take:"electronics",rate:4};
  assert.deepEqual(quote([unit],hand,{lifeSupport:4},{electronics:1},5,ledger),[unit]);
  assert.equal(quote([unit],hand,{lifeSupport:4},{electronics:1},5),null);
  move(hand,supply,{lifeSupport:4,P:3},5,ledger);
  assert.deepEqual(supply,ledger.caps);
});
