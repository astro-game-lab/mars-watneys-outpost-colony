import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,legal,project,replay} from "../src/rules/engine.js";
import {catalogue} from "../src/rules/progress.js";
import {deal,release} from "../src/rules/card-stock.js";
import {count,types} from "../src/rules/world.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {seeded} from "./scenario.js";
import {geometry,installSpatial,mapForV4} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {topologyView} from "../src/rules/topology.js";
import {decision} from "../src/schedule.js";
installSpatial(spatial);
const config=(seats=3,mode="fixed")=>({gameType:"dominion",scenarioId:"beyond-the-outpost",rulesetVersion:1,mapRevision:2025,seats,mode});
const board=s=>{const g=topologyView(geometry(s));return {graph:g,vertices:g.vertices.map(v=>v.id),edges:g.edges,incident:Object.fromEntries(g.vertices.map(v=>[v.id,g.incident(v.id)]))}};

const make=(seats=3)=>{const s=createIsolatedV4(config(seats),seeded(302));s.phase="action";return s};
const fund=(s,id,bundle)=>move(s.bank,s.players[id].hand,bundle,s.config.seats,ledgerFor(s.config));
const send=(s,action,actor=s.active,draw=()=>0)=>step(s,{actor,action,version:4,revision:s.revision,id:"test:"+s.revision},draw);
const key=(s,id)=>s.progressStock.cards[id].key;
function give(s,id,kind){
 const def=catalogue.find(d=>d.key===kind),pile=s.progressStock.piles[def.pile];
 const n=pile.findIndex(k=>key(s,k)===kind);assert.ok(n>=0,kind);
 const [cardId]=pile.splice(n,1);pile.unshift(cardId);assert.ok(deal(s.progressStock,id,def.pile));return cardId;
}
function play(s,kind,id=s.active){const cardId=give(s,id,kind);return send(s,{type:"playProgress",cardId},id)}
function choose(s,target,id=s.progressFlow.actor,draw=()=>0){
 const a=legal(s,id).find(a=>a.type==="progressChoose"&&a.target===String(target));assert.ok(a,JSON.stringify({target,flow:s.progressFlow,legal:legal(s,id)}));return send(s,a,id,draw);
}
function chooseFirst(s){return choose(s,s.progressFlow.targets[0])}
function bundle(s,pay,id=s.progressFlow.actor){const a=legal(s,id).find(a=>a.type==="progressBundle");assert.ok(a);return send(s,{...a,pay},id)}
function check(s){
 const stock=s.progressStock;
 const ids=[...Object.values(stock.piles).flat(),...stock.players.flatMap(p=>[...p.awards,...p.privateIds])];
 assert.equal(ids.length,54);assert.equal(new Set(ids).size,54);assert.deepEqual([...ids].sort(),Object.keys(stock.cards).sort());
 for(const [k,n] of Object.entries(ledgerFor(s.config).caps))assert.equal(n,s.bank[k]+s.players.reduce((a,p)=>a+p.hand[k],0),k);
}
const site=(s,id,v,kind="habitat")=>s.buildings[v]={owner:id,kind};
const vertices=geometry(make()).initial;
function placeRoad(s,id,v=vertices[0]){const e=board(s).incident[v].find(e=>e.tiles.some(k=>s.tiles.find(t=>t.id===k).resource!=="open"));s.roads[e.id]=id;return e}
function guardian(s,owner,v,rank=1,ready=false){s.units[v]={id:"fixture:"+v,owner,rank,ready};}
test("three technological decks and projected privacy are exact and cards conserved",()=>{
 const s=make();assert.equal(catalogue.length,25);
 for(const [k,n] of Object.entries(s.progressStock.piles))assert.equal(n.length,18,k);
 give(s,0,"control");give(s,1,"intelligence");
 assert.equal(project(s,1).progress[0].hand,undefined);
 assert.equal(project(s,null).progress[1].hand,undefined);
 assert.equal(project(s,0).progress[0].hand[0].key,"control");
 assert.equal(project(s,null).progressStock,undefined);check(s);
});
test("Control uses two chosen faces, independent event and pre-roll only",()=>{
 let s=make();const card=give(s,0,"control");assert.throws(()=>send(s,{type:"playProgress",cardId:card}));
 s.phase="roll";s=send(s,{type:"playProgress",cardId:card});
 assert.equal(s.progressFlow.targets.length,36);assert.throws(()=>choose(s,"7:1"));
 s=choose(s,"3:4",0,()=>3);assert.deepEqual(s.lastRoll.dice,[3,4]);
 assert.equal(s.lastRoll.event,"marauder");assert.equal(s.raid.position,1);assert.equal(s.phase,"action");check(s);
});
test("Efficiency zero-cost level 1 still requires an Outpost",()=>{
 let s=make();site(s,0,vertices[0],"base");s=play(s,"efficiency");
 s=choose(s,"research");assert.equal(s.players[0].tracks.research,1);assert.equal(s.players[0].hand.electronics,0);check(s);
 let t=make();t=play(t,"efficiency");assert.equal(t.phase,"action");assert.equal(t.progressStock.players[0].privateIds.length,0);check(t);
});
test("Fortification applies actual wall without changing material balance",()=>{
 let s=make();site(s,0,vertices[0],"base");s=play(s,"fortification");
 s=choose(s,vertices[0]);assert.equal(s.buildings[vertices[0]].perimeter,true);assert.equal(s.players[0].hand.M,0);check(s);
});
test("Recalibration swaps permitted number chits and preserves pirate",()=>{
 let s=make();s.pirate=s.tiles[0].id;const a=s.tiles.find(t=>t.number===3),b=s.tiles.find(t=>t.number===4);
 const pirate=s.pirate;s=play(s,"recalibration");assert.ok(!s.progressFlow.targets.includes(s.tiles.find(t=>t.number===6).id));s=choose(s,a.id);assert.ok(!s.progressFlow.targets.includes(a.id));s=choose(s,b.id);
 assert.equal(s.tiles.find(t=>t.id===a.id).number,4);assert.equal(s.tiles.find(t=>t.id===b.id).number,3);assert.equal(s.pirate,pirate);check(s);
});
for(const [kind,resource] of [["hydroponics","F"],["extraction","W"]])test(kind+" counts distinct tiles, not buildings",()=>{
 let s=make();const idx=s.tiles.findIndex(t=>t.resource===resource);
 const tile=board(s).graph.tiles[idx];site(s,0,tile.corners[0],"base");site(s,0,tile.corners[1]);
 const n=s.tiles.filter((t,i)=>t.resource===resource&&board(s).graph.tiles[i].corners.some(v=>s.buildings[v]?.owner===0)).length;
 s=play(s,kind);assert.equal(s.players[0].hand[resource],2*n);check(s);
});
test("Expansion upgrades paid Habitat at reduced cost, exactly once",()=>{
 let s=make();site(s,0,vertices[0]);fund(s,0,{F:1,W:2});s=play(s,"expansion");s=choose(s,vertices[0]);
 assert.equal(s.buildings[vertices[0]].kind,"base");assert.equal(count(s.players[0].hand),0);check(s);
});
for(const [kind,idx,track] of [["breakthrough",0,"research"],["charter",2,"security"]])test(kind+" awards public VP on draw",()=>{
 let s=make();s.phase="roll";s.players[0].tracks[track]=1;
 const p=s.progressStock.piles[track];const i=p.findIndex(k=>key(s,k)===kind);
 p.unshift(...p.splice(i,1));
 const d=[0,1,idx];s=send(s,{type:"roll"},0,()=>d.shift());
 assert.deepEqual(project(s,1).progress[0].awards,[kind]);assert.equal(s.players[0].points,1);assert.equal(s.progressStock.players[0].privateIds.length,0);check(s);
});
test("Route Engineering places two connected free Roads and allows legal completion",()=>{
 let s=make();site(s,0,vertices[0]);s=play(s,"route-engineering");
 s=choose(s,s.progressFlow.targets.find(t=>t.startsWith("road|")));s=choose(s,s.progressFlow.targets.find(t=>t.startsWith("road|")));
 assert.equal(Object.values(s.roads).filter(i=>i===0).length,2);assert.equal(s.phase,"action");check(s);
});
test("Refit upgrades at most two different units free, respecting rank restrictions",()=>{
 let s=make();guardian(s,0,vertices[0]);guardian(s,0,vertices[1]);
 s=play(s,"refit");s=choose(s,vertices[0]);assert.ok(!s.progressFlow.targets.includes(vertices[0]));s=choose(s,vertices[1]);
 assert.equal(s.units[vertices[0]].rank,2);assert.equal(s.units[vertices[1]].rank,2);check(s);
});
test("Supply Exchange recipient choice, atomic transfer, per-opponent limit and continuation",()=>{
 let s=make();fund(s,0,{P:2});fund(s,1,{fuel:1});s=play(s,"supply-exchange");s=choose(s,1);s=choose(s,"P");
 assert.equal(s.progressFlow.actor,1);assert.equal(project(s,2).progressChoice.targets,undefined);
 assert.equal(s.players[0].hand.P,2);s=choose(s,"fuel",1);
 assert.equal(s.players[0].hand.fuel,1);assert.equal(s.players[1].hand.P,1);
 assert.ok(!s.progressFlow.targets.includes("1"));s=choose(s,2);s=choose(s,"P");
 assert.equal(s.players[0].hand.P,1);assert.equal(s.phase,"action");check(s);
});
test("Priority Claim reveals qualifying hand only to actor, takes two available cards",()=>{
 let s=make();s.players[1].points=5;fund(s,1,{M:1,electronics:1});s=play(s,"priority-claim");s=choose(s,1);
 assert.equal(project(s,0).progressChoice.reveal.M,1);assert.equal(project(s,2).progressChoice.reveal,undefined);
 assert.equal(project(s,1).progressChoice.targets,undefined);s=choose(s,"M");s=choose(s,"electronics");
 assert.equal(s.players[0].hand.M,1);assert.equal(s.players[0].hand.electronics,1);assert.equal(project(s,0).progressChoice,null);check(s);
});
test("Envoy transfers control/point and grants basic rate",()=>{
 let s=make();const t=s.tiles.find(x=>types.includes(x.resource));const idx=s.tiles.indexOf(t);site(s,0,board(s).graph.tiles[idx].corners[0]);
 s=play(s,"envoy");s=choose(s,t.id);assert.equal(s.envoy.owner,0);
 assert.equal(s.players[0].points,2);fund(s,0,{[t.resource]:2});assert.ok(legal(s,0).some(a=>a.type==="exchange"&&a.give===t.resource&&a.rate===2));
 site(s,1,board(s).graph.tiles[idx].corners[1]);s.active=1;s=play(s,"envoy");s=choose(s,t.id);assert.equal(s.envoy.owner,1);assert.equal(s.players[0].points,1);assert.equal(s.players[1].points,2);check(s);
});
test("Trade Contract gives one temporary type, expires at turn end",()=>{
 let s=make();fund(s,0,{fuel:2});s=play(s,"trade-contract");s=choose(s,"fuel");
 assert.ok(legal(s,0).some(a=>a.type==="exchange"&&a.give==="fuel"&&a.rate===2));s=send(s,{type:"end"});
 assert.equal(s.players[0].tradeContract,undefined);check(s);
});
for(const [kind,k,n] of [["resource-consolidation","M",2],["commodity-consolidation","lifeSupport",1]])test(kind+" collects from each opponent, capped",()=>{
 let s=make();fund(s,1,{[k]:3});fund(s,2,{[k]:1});s=play(s,kind);s=choose(s,k);
 assert.equal(s.players[0].hand[k],n+1);assert.equal(s.players[1].hand[k],3-n);assert.equal(s.players[2].hand[k],0);check(s);
});
test("Clearance removes open own road with free legal replacement",()=>{
 let s=make();site(s,0,vertices[0]);const e=placeRoad(s,0);s=play(s,"clearance");s=choose(s,"road|"+e.id);
 assert.equal(s.roads[e.id],undefined);s=choose(s,s.progressFlow.targets.find(x=>x!=="road|"+e.id&&x!=="done"));
 assert.equal(Object.values(s.roads).length,1);check(s);
});
test("Intelligence reveal excludes public awards and nonactor views",()=>{
 let s=make();const wanted=give(s,1,"control");give(s,1,"charter");s=play(s,"intelligence");s=choose(s,1);
 assert.deepEqual(project(s,0).progressChoice.reveal,[{id:wanted,key:"control"}]);assert.equal(project(s,2).progressChoice.reveal,undefined);
 s=choose(s,wanted);assert.equal(s.progressStock.players[0].privateIds[0],wanted);assert.equal(s.progressStock.players[1].awards.length,1);check(s);
});
test("Mobilization readies standby units without further same-turn relocation",()=>{
 let s=make();guardian(s,0,vertices[0]);guardian(s,0,vertices[1]);s=play(s,"mobilization");
 assert.ok(Object.values(s.units).every(u=>u.ready&&u.activated===s.turn));assert.ok(!legal(s,0).some(a=>a.type==="relocate"));check(s);
});
test("Displacement selects a rival connected unit, retreat only by owner",()=>{
 let s=make();const v=vertices[0],inc=board(s).incident[v];assert.ok(inc.length>=2);
 s.roads[inc[0].id]=0;s.roads[inc[1].id]=1;guardian(s,1,v);
 s=play(s,"displacement");s=choose(s,v);
 assert.equal(s.progressFlow.actor,1);const dest=s.progressFlow.targets[0];assert.throws(()=>choose(s,dest,0));s=choose(s,dest,1);
 assert.equal(s.units[dest].owner,1);assert.equal(s.units[v],undefined);check(s);
});
test("Levy blocked before pirate activation, one loss per neighboring player, not fair-filtered",()=>{
 let s=make();const card=give(s,0,"levy");assert.throws(()=>send(s,{type:"playProgress",cardId:card}));
 s.raid.arrivals=1;s.pirate=s.tiles.find(t=>types.includes(t.resource)).id;const tile=s.tiles.find(t=>types.includes(t.resource)&&t.id!==s.pirate),vs=board(s).graph.tile(tile.id).corners;
 site(s,1,vs[0]);site(s,1,vs[1]);site(s,2,vs[2]);fund(s,1,{M:2});fund(s,2,{fuel:2});s.players[2].losses=8;
 s=send(s,{type:"playProgress",cardId:card});s=choose(s,tile.id,0,()=>0);
 assert.equal(s.players[0].hand.M,1);assert.equal(s.players[0].hand.fuel,1);assert.equal(s.players[1].hand.M,1);assert.equal(s.players[2].hand.fuel,1);check(s);
});
test("Defection target selects their own piece, replacement optional same/lower strength",()=>{
 let s=make();guardian(s,1,vertices[0],2,true);const v=vertices[3];placeRoad(s,0,v);
 s=play(s,"defection");s=choose(s,1);s=choose(s,vertices[0],1);
 assert.equal(s.units[vertices[0]],undefined);assert.equal(s.progressFlow.actor,0);
 const choice=s.progressFlow.targets.find(t=>t.endsWith("|2"));s=choose(s,choice);
 assert.equal(s.units[choice.split("|")[0]].rank,2);assert.equal(s.units[choice.split("|")[0]].ready,true);check(s);
});
test("Solidarity choices from eligible players, exact bundle and no hidden exposure",()=>{
 let s=make();s.players[1].points=3;s.players[2].points=2;fund(s,1,{M:2});fund(s,2,{fuel:1});s=play(s,"solidarity");
 assert.equal(s.progressFlow.actor,1);assert.equal(project(s,0).progressChoice.targets,undefined);
 assert.throws(()=>bundle(s,{M:1}));s=bundle(s,{M:2});assert.equal(s.progressFlow.actor,2);s=bundle(s,{fuel:1});
 assert.equal(s.players[0].hand.M,2);assert.equal(s.players[0].hand.fuel,1);check(s);
});
test("Disruption affected seats discard exact floor half of combined hand",()=>{
 let s=make();fund(s,1,{M:2,fuel:3});fund(s,2,{F:2});s=play(s,"disruption");
 assert.equal(s.progressFlow.quantity,2);assert.throws(()=>bundle(s,{M:2,fuel:1}));s=bundle(s,{M:1,fuel:1});s=bundle(s,{F:1});
 assert.equal(count(s.players[1].hand),3);assert.equal(s.players[2].hand.F,1);check(s);
});
test("Outside turn overflow is mandatory before production; own overflow blocks End only",()=>{
 let s=make();for(const k of ["control","efficiency","fortification","recalibration"])give(s,1,k);
 s.players[1].tracks.research=1;s.phase="roll";
 const top=s.progressStock.piles.research;const i=top.findIndex(k=>!s.progressStock.cards[k].publicAward);top.unshift(...top.splice(i,1));
 const draws=[0,0,0];s=send(s,{type:"roll"},0,()=>draws.shift());assert.equal(s.progressFlow.card,"overflow");assert.equal(s.progressFlow.actor,1);s=chooseFirst(s);assert.equal(s.phase,"action");assert.equal(s.progressStock.players[1].privateIds.length,4);
 for(const k of ["control","efficiency","expansion","extraction","hydroponics"])give(s,0,k);
 assert.ok(!legal(s,0).some(x=>x.type==="end"));s=send(s,legal(s,0).find(x=>x.type==="progressDiscard"));assert.ok(legal(s,0).some(x=>x.type==="end"));check(s);
});
test("All progress cards preserve original event replay over actual seeded opening",()=>{
 const draw=seeded(71);
 let s=createIsolatedV4(config(3,"variable"),draw);
 for(let i=0;s.phase!=="roll"&&i<100;i++){const id=decision(s);const a=legal(s,id)[0];s=send(s,a,id,draw)}
 assert.equal(s.phase,"roll");s=send(s,{type:"roll"},s.active,draw);
 while(s.phase==="discard"||s.phase==="pirate"){
  const a=s.phase==="discard"?Object.keys(s.owed)[0]:s.active;
  if(s.phase==="discard"){
   const bundle={};let due=s.owed[a];for(const k of ledgerFor(s.config).keys){let n=Math.min(s.players[a].hand[k],due);if(n)bundle[k]=n;due-=n}
   s=send(s,{type:"discard",pay:bundle},Number(a),draw);
  }else s=send(s,legal(s,a)[0],a,draw);
 }
 check(s);assert.deepEqual(replay(s,mapForV4),s);
});
test("combined free route can build Rover; Clearance replacement remains Rover",()=>{
 let s=make(),g=geometry(s);
 const v=g.initial.find(v=>{site(s,0,v);const ok=legal(s,0).length&&g.incident[v].some(e=>
   g.edges[e].tiles.some(t=>s.tiles.find(x=>x.id===t).resource==="open"));delete s.buildings[v];return ok});
 assert.ok(v);site(s,0,v);s=play(s,"route-engineering");
 const target=s.progressFlow.targets.find(x=>x.startsWith("rover|"));
 assert.ok(target);s=choose(s,target);assert.equal(s.rovers[target.split("|")[1]],0);
 s=choose(s,"done");const id=target.split("|")[1];
 s=play(s,"clearance");s=choose(s,"rover|"+id);
 assert.ok(s.progressFlow.targets.every(t=>t==="done"||t.startsWith("rover|")));
 s=choose(s,s.progressFlow.targets.find(t=>t!=="done"));
 assert.equal(Object.values(s.rovers).length,1);assert.equal(Object.values(s.roads).length,0);check(s);
});
