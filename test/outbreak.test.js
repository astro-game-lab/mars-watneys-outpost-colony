import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,legal,project,replay} from "../src/rules/engine.js";
import {geometry,mapForV4,installSpatial} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {newSpatial} from "../src/v4-spatial.js";
import {occupiedTile,blockedRoad,blockedBuilding} from "../src/rules/v4-outbreak.js";
import {longest,score,count,types} from "../src/rules/world.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const config=seats=>({gameType:"frontier",scenarioId:"sentinel-outbreak",seats,mode:"variable",mapRevision:2021,rulesetVersion:1});
const make=(seats=3)=>createIsolatedV4(config(seats),seeded(41));
const send=(s,a,actor=s.active,draw=()=>0)=>step(s,{id:"c"+s.revision,version:4,revision:s.revision,actor,action:a},draw);
const fund=(s,id,bundle)=>move(s.bank,s.players[id].hand,bundle,s.config.seats,ledgerFor(s.config));
const tile=(s,id)=>s.tiles.find(t=>t.id===id);
function check(s){
 const p=s.scenario.outbreak,ids=[...p.supply,...Object.values(p.occupied).flat(),...p.cleared];
 assert.equal(ids.length,18);assert.equal(new Set(ids).size,18);assert.equal(p.deployed,18-p.supply.length);
 for(const [k,n] of Object.entries(ledgerFor(s.config).caps))assert.equal(s.bank[k]+s.players.reduce((a,q)=>a+q.hand[k],0),n);
}
test("Sentinel Outbreak layout and strict five-resource first-roll contract vs Dominion",()=>{
 for(const seats of [3,4]){
  for(let seed=0;seed<64;seed++){
   const m=newSpatial(config(seats),seed);assert.equal(m.graph.tiles.length,56);assert.equal(m.graph.regions.home.length,19);
   assert.equal(m.graph.markers.filter(m=>m.type==="outbreak-source").length,3);
   assert.ok(!m.graph.markers.some(m=>m.type.includes("threat")));
  }
 }
 const cases=[config(3),{gameType:"dominion",scenarioId:"beyond-the-outpost",seats:3,mode:"variable",mapRevision:2025,rulesetVersion:1}];
 for(const c of cases){
   const source=seeded(64);let s=createIsolatedV4(c,source),mem=emptyTurn();
   for(let i=0;i<100&&s.phase!=="roll";i++){
     const actor=decision(s),a=chooseBot(project(s,actor),actor,"Medium",mem,()=>0.5);s=send(s,a,actor,source);mem=advance(mem,a);
   }
   assert.equal(s.phase,"roll");const advanced=c.gameType==="dominion";
   if(!advanced){assert.equal(s.scenario.outbreak.deployed,0);assert.equal(s.deck.length,25);}
   const d=[0,0,3];s=send(s,{type:"roll"},s.active,()=>d.shift());
   const v=project(s,s.active);
   assert.equal(Object.keys(v.players[s.active].hand).length,advanced?8:5);
   for(const key of ["progress","units","raid"])assert.equal(key in v,advanced);
   assert.equal("event" in v.lastRoll,advanced);assert.equal(v.deckSize>0,!advanced);
   assert.equal(v.army,null);assert.equal("outbreak" in v,!advanced);
   assert.deepEqual(replay(s,mapForV4),s);
 }
});
test("post-opening construction gathers evenly, no re-entry after early clear",()=>{
 for(const seats of [3,4]){
  let s=make(seats);s.phase="action";s.turn=2;
  const v=geometry(s).initial[0];s.buildings[v]={kind:"habitat",owner:0};fund(s,0,{F:2,W:3});
  s=send(s,{type:"base",vertex:v});
  const p=s.scenario.outbreak;
  assert.equal(p.deployed,seats===3?3:2);
  const stacks=p.sources.map(k=>p.occupied[k]?.length??0);assert.ok(Math.max(...stacks)-Math.min(...stacks)<=1);
  const key=p.sources.find(k=>occupiedTile(s,k)),id=p.occupied[key].at(-1),ix=s.deck.indexOf("guardian");
  s.deck.splice(ix,1);s.players[0].cards.push({kind:"guardian",turn:0});
  s=send(s,{type:"guardian",tile:key});assert.ok(s.scenario.outbreak.cleared.includes(id));
  assert.equal(s.players[0].played.at(-1),"guardian");assert.equal(s.army,null);check(s);
 }
});
function spreadFixture(){
 const s=make(),g=geometry(s),p=s.scenario.outbreak;
 const sources=new Set(p.sources),numbered=g.tiles.filter(t=>g.regions.home.includes(t.id)&&types.includes(tile(s,t.id).resource));
 const a=numbered.find(t=>!t.neighbors.some(n=>sources.has(n))&&t.neighbors.some(n=>n&&numbered.some(x=>x.id===n)));
 const near=a.neighbors.find(n=>numbered.some(x=>x.id===n));
 const b=numbered.find(t=>t.id!==a.id&&t.id!==near&&t.neighbors.some(n=>sources.has(n)));
 assert.ok(a&&near&&b);assert.ok(!a.neighbors.includes(p.sources[0]));
 p.occupied={};const ids=p.supply.splice(0);
 for(const [i,n] of [4,2,1].entries())p.occupied[p.sources[i]]=ids.splice(0,n);
 p.occupied[near]=[ids.shift()];p.cleared=ids;p.deployed=18;
 // Controlled dice fixture: only the two selected targets produce on six.
 for(const t of s.tiles)t.number=null;
 tile(s,a.id).number=6;tile(s,b.id).number=6;
 const va=a.corners.find(v=>!b.corners.includes(v)),vb=b.corners.find(v=>v!==va&&!a.corners.includes(v));
 s.buildings[va]={owner:0,kind:"habitat"};s.buildings[vb]={owner:1,kind:"habitat"};
 s.phase="roll";return {s,a:a.id,b:b.id,near};
}
test("ordinary production before simultaneous spread, nonadjacent fullest stack supplies both, later rolls blocked",()=>{
 let {s,a,b}=spreadFixture();let dice=[2,2];s=send(s,{type:"roll"},0,()=>dice.shift());
 assert.ok(occupiedTile(s,a)&&occupiedTile(s,b));
 assert.deepEqual(s.scenario.outbreak.sources.map(k=>s.scenario.outbreak.occupied[k]?.length??0),[2,2,1]);
 assert.equal(s.players[0].hand[tile(s,a).resource],1);assert.equal(s.players[1].hand[tile(s,b).resource],1);
 const before=s.players.map(p=>({...p.hand}));s.phase="roll";dice=[2,2];s=send(s,{type:"roll"},0,()=>dice.shift());
 assert.deepEqual(s.players.map(p=>p.hand),before);check(s);
});
test("occupied terrain blocks road/VP and Guardian clears one entity restoring production and route",()=>{
 let s=make(),g=geometry(s),p=s.scenario.outbreak;
 const interior=Object.values(g.vertices).find(v=>v.tiles.length===3&&v.tiles.every(k=>g.regions.home.includes(k)&&types.includes(tile(s,k).resource)));
 assert.ok(interior);const edge=g.incident[interior.id].find(e=>g.edges[e].tiles.length===2),cleared=g.edges[edge].tiles[0];
 for(const k of interior.tiles){p.occupied[k]=[p.supply.pop()];p.deployed++;}
 s.roads[edge]=0;s.buildings[interior.id]={owner:0,kind:"habitat"};
 s.phase="action";s.turn=2;assert.ok(blockedRoad(s,edge,g)&&blockedBuilding(s,interior.id,g));
 assert.equal(longest(s,0,g),0);score(s,g);assert.equal(s.players[0].points,0);
 const coast=Object.values(g.vertices).find(v=>v.tiles.length<3);assert.ok(!blockedBuilding(s,coast.id,g));
 const i=s.deck.indexOf("guardian");s.deck.splice(i,1);s.players[0].cards.push({kind:"guardian",turn:0});
 s=send(s,{type:"guardian",tile:cleared});
 assert.ok(!blockedRoad(s,edge,g)&&!blockedBuilding(s,interior.id,g));assert.equal(longest(s,0,g),1);assert.equal(s.players[0].points,1);
 assert.equal(s.scenario.outbreak.cleared.length,1);assert.equal(s.pirate,null);assert.equal(s.travel,null);check(s);
});
test("roll seven discards, then fair direct victim choice; no pirate or empty-victim deadlock",()=>{
 let s=make();s.phase="roll";fund(s,1,{O:8});fund(s,2,{M:1});s.players[2].losses=1;
 let d=[0,5];s=send(s,{type:"roll"},0,()=>d.shift());assert.equal(s.phase,"discard");
 s=send(s,{type:"discard",pay:{O:4}},1);assert.equal(s.phase,"victim");
 assert.deepEqual(legal(s,0),[{type:"takeResource",victim:1}]);assert.throws(()=>send(s,{type:"takeResource",victim:2}));
 s=send(s,{type:"takeResource",victim:1});assert.equal(s.players[0].hand.O,1);assert.equal(s.players[1].losses,1);assert.equal(s.phase,"action");
 assert.equal(s.pirate,null);assert.equal(s.travel,null);check(s);
 s=make();s.phase="roll";d=[0,5];s=send(s,{type:"roll"},0,()=>d.shift());assert.equal(s.phase,"action");
});
test("basic v4 hub-choice continuation pays once and delays spread until choice",()=>{
 let {s,a,b}=spreadFixture();const g=geometry(s),hub=s.tiles.find(t=>t.resource==="hub");
 hub.number=6;const v=g.tiles.find(t=>t.id===hub.id).corners[0];s.buildings[v]={owner:2,kind:"habitat"};
 let d=[2,2];s=send(s,{type:"roll"},0,()=>d.shift());assert.equal(s.phase,"hub");assert.ok(!occupiedTile(s,a)&&!occupiedTile(s,b));
 s=send(s,{type:"hub",resource:"F"},2);assert.equal(s.phase,"action");
 assert.ok(occupiedTile(s,a)&&occupiedTile(s,b));assert.equal(s.players[2].hand.F,1);
 assert.equal(s.players[0].hand[tile(s,a).resource],1);check(s);
});
