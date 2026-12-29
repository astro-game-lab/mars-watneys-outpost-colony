import test from "node:test";
import assert from "node:assert/strict";
import {create,legal,project,replay,step} from "../src/rules/engine.js";
import {settleClaims,produce,move} from "../src/rules/actions.js";
import {boardFor,count} from "../src/rules/world.js";
import {ledgerFor} from "../src/profiles.js";
import {chooseBot,levels} from "../src/bot.js";
import {seeded} from "./scenario.js";

const make=(seats=3,mode="fixed",draw=seeded(5))=>create({gameType:"ascendancy",rulesetVersion:1,seats,mode},draw);
const send=(s,action,id=s.active,draw=seeded(25))=>step(s,{version:3,actor:id,action,revision:s.revision,id:"v3:"+s.revision},draw);
function check(s){
  for(const [key,cap] of Object.entries(ledgerFor(s.config).caps)){
    const amounts=[s.bank[key],...s.players.map(p=>p.hand[key])];
    assert.ok(amounts.every(n=>Number.isInteger(n)&&n>=0));
    assert.equal(count(amounts),cap);
  }
}
for(const seats of [3,4,5,6])for(const mode of ["fixed","variable"])
test("Ascendancy opening and replay "+seats+" "+mode,()=>{
  for(const level of levels){
    const draw=seeded(seats+levels.indexOf(level)),bot=seeded(67);
    let s=make(seats,mode,draw);
    assert.ok(s.config.fair);
    assert.equal(s.deck.length,0);
    assert.equal(s.tiles.length,seats<5?19:30);
    assert.equal(s.pirate,null);
    const placed=[];
    while(s.phase!=="roll"){
      assert.ok(s.revision<80);
      const id=s.active,view=project(s,id);
      const a=chooseBot(view,id,level,{},()=>bot(10000)/10000);
      if(s.phase==="initialHabitat"){
        assert.equal(a.type,placed.length<seats?"habitat":"base");
        placed.push(id);
      }
      if(s.phase==="initialRoad") assert.ok(boardFor(seats).graph.edges.get(a.edge).ends.includes(s.anchor));
      s=send(s,a,id,draw);
      check(s);
      if(a.type==="base"){
        const tiles=boardFor(seats).graph.vertices.get(a.vertex).tiles;
        assert.equal(count(s.players[id].hand),s.tiles.filter(t=>tiles.includes(t.id)&&t.resource!=="B").length);
      }
    }
    assert.deepEqual(placed.slice(seats),placed.slice(0,seats).reverse());
    for(const p of s.players){
      assert.equal(p.points,3);
      assert.equal(project(s,p.id).players[p.id].commodities,0);
      assert.equal(project(s).players[p.id].hand,undefined);
    }
    if(seats>4)assert.equal(s.primary,s.active);
    s=send(s,{type:"roll"},s.active,draw);
    assert.equal(s.phase,"action");
    assert.ok(!legal(s,s.active).some(a=>a.type==="buy"));
    check(s);
    assert.deepEqual(replay(s),s);
    assert.throws(()=>replay({...s,config:{...s.config,profileId:"other"}}));
  }
});
function fund(s,id,cards){move(s.bank,s.players[id].hand,cards,s.config.seats,ledgerFor(s.config))}
test("split yield and independent supply shortages",()=>{
  for(const [key,extra] of Object.entries({P:"electronics",W:"fuel",O:"lifeSupport",F:"F",M:"M"})){
    const s=make(),i=s.tiles.findIndex(t=>t.resource===key);
    const v=boardFor(3).graph.tiles[i].corners[0];
    s.tiles[i].number=22;s.buildings[v]={owner:0,kind:"base"};
    produce(s,22);check(s);
    assert.equal(count(s.players[0].hand),2);
    assert.equal(s.players[0].hand[extra],key===extra?2:1);
  }
  const s=make();fund(s,2,{fuel:11});
  settleClaims(s,[{fuel:1,F:1},{fuel:1},{}]);assert.equal(s.bank.fuel,1);
  assert.equal(s.players[0].hand.F,1);
  settleClaims(s,[{fuel:2},{},{}]);assert.equal(s.bank.fuel,0);check(s);
});
test("mixed offers, hidden counter, stale and unfunded payments",()=>{
  let s=make();s.phase="action";fund(s,0,{M:1,fuel:1});fund(s,1,{electronics:1});
  const offer={type:"offer",give:{M:1,fuel:1},want:{electronics:1}};
  for(const give of [{fuel:2},{fuel:-1},{unknown:1},{},{electronics:1}])
    assert.throws(()=>send(s,{...offer,give}));
  s=send(s,offer);s=send(s,{type:"counter",request:{fuel:1}},1);
  assert.deepEqual(project(s,2).offer.responses[1],{type:"counter"});
  const old=s;
  s=send(s,{type:"settle",partner:1});check(s);
  assert.equal(s.players[0].hand.electronics,1);
  assert.throws(()=>step(s,s.log.at(-1).command));
  assert.equal(old.players[0].hand.fuel,1);
});
test("discard and uniform retrieval include commodities",()=>{
  let s=make();s.phase="roll";fund(s,1,{lifeSupport:8});
  let values=[2,3,0];s=send(s,{type:"roll"},0,()=>values.shift());
  assert.equal(s.owed[1],4);
  s=send(s,chooseBot(project(s,1),1,"Hard"),1);
  assert.equal(s.phase,"action");check(s);
  s.phase="pirate";s.resume="action";s.pirate=s.tiles[0].id;
  s.buildings[boardFor(3).graph.tiles[1].corners[0]]={kind:"habitat",owner:1};
  s=send(s,legal(s,0).find(a=>a.victim===1),0,n=>n-1);
  assert.equal(s.players[0].hand.lifeSupport,1);check(s);
});
test("station and supply quotes settle atomically",()=>{
  let s=make();s.phase="action";
  const edge=s.stations[0].edge;
  s.buildings[boardFor(3).graph.edges.get(edge).ends[0]]={owner:0,kind:"habitat"};
  s.stations=[{edge,resource:"P"}];fund(s,0,{P:2,fuel:4});
  const action={type:"batch",give:{P:2,fuel:4},want:{lifeSupport:2}};
  const before=structuredClone(s);
  assert.throws(()=>send(s,{...action,want:{fuel:1,lifeSupport:1}}));
  assert.deepEqual(s,before);
  s=send(s,action);
  assert.equal(s.players[0].hand.lifeSupport,2);check(s);
  s.stations=[{edge,resource:"any"}];fund(s,0,{fuel:3});
  const a=legal(s,0).find(a=>a.type==="exchange"&&a.give==="fuel"&&a.rate===3&&a.take==="M");
  s=send(s,a);assert.equal(s.players[0].hand.M,1);check(s);
});
