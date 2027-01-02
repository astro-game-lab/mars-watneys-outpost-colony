import test from "node:test";
import assert from "node:assert/strict";
import {compileSlots} from "../src/board.js";
import {chooseDiscoveryBot} from "../src/discovery-bot.js";
import {createIsolatedV6,step,project,replay} from "../src/rules/engine.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {seeded} from "./scenario.js";
const raw=compileSlots([[0,0],[2,0],[4,0],[6,0],[8,0]]);
const geometry={tiles:raw.tiles,edges:Object.fromEntries(raw.edges),vertices:Object.fromEntries(raw.vertices)};
const [home,water,sea,control,hidden]=raw.tiles;
const shared=(a,b)=>a.sides.find(e=>b.sides.includes(e));
function fixture({phase="movement",kind="meteorite-recovery"}={}){
 const s={version:6,config:{gameType:"discovery",scenarioId:kind,seats:3},phase,active:0,
  players:[{id:0,hand:{P:2,M:2,O:2,F:2,W:2},inventory:{habitat:4,road:14,rover:2,colonist:2,depot:3,crew:8}},
    {id:1,points:2},{id:2,points:3}],geometry,tiles:raw.tiles.map(t=>({id:t.id,resource:t.id===home.id?"P":t.id===hidden.id?"unknown":"open",number:t.id===home.id?8:null})),
  buildings:{[home.corners[0]]:{owner:0,kind:"depot"}},roads:{},rovers:{},
  discoveryGeometry:{regions:{[home.id]:"home",[hidden.id]:"north"},missionControl:{tile:control.id,vertices:[control.corners[0],control.corners[3]]}},
  discovery:{rovers:{a:{id:"a",owner:0,edge:shared(water,sea),remaining:4,cargo:[{id:"m",kind:"meteorite"}]}},
    depots:{[home.corners[0]]:{owner:0,cargo:[]}},sites:{},credits:[2,2,2],benefits:[{drive:0,exchange:0,intelligence:[]}],
    missions:{liberation:{positions:[0,0,0],steps:7},recovery:{positions:[0,0,0],steps:7}},pirate:null,movement:{actor:0,selected:"a",finished:[]}},
  actions:[]};
 // Detect accidental use of seeded hidden layouts in a projected strategy.
 Object.defineProperty(s,"layout",{get(){throw Error("Private layout accessed");}});
 Object.defineProperty(s.discovery,"privateFog",{get(){throw Error("Private fog accessed");}});
 return s;
}
const pick=s=>chooseDiscoveryBot(s,0,"Medium",{steps:1},()=>0);
test("Discovery bot follows visible legal movement toward a loaded Meteorite's Mission Control",()=>{
 const s=fixture(),r=s.discovery.rovers.a;
 const e=geometry.edges[r.edge],moves=[...new Set(e.ends.flatMap(v=>Object.values(geometry.edges).filter(x=>x.ends.includes(v)).map(x=>x.id)))].filter(x=>x!==r.edge);
 s.actions=moves.map(to=>({type:"discoveryMove",rover:"a",to,tribute:0}));
 s.actions.push({type:"discoveryFinishRover",rover:"a"},{type:"discoveryEndMovement"});
 const chosen=pick(s);assert.equal(chosen.type,"discoveryMove");
 // Edge at the eastern/MC side of the current shared border is preferred.
 assert.ok(geometry.edges[chosen.to].tiles.includes(sea.id));
 assert.ok(s.actions.includes(chosen));
});
test("Discovery bot search and direct delivery act before movement, even at zero MPs",()=>{
 const s=fixture();s.discovery.rovers.a.remaining=0;
 const search={type:"discoverySearch"},select={type:"discoverySelectRover",rover:"a"},deliver={type:"discoveryDeliverCargo",rover:"a",cargo:"m"};
 s.discovery.movement.selected=null;s.actions=[select,search,{type:"discoveryEndMovement"}];assert.equal(pick(s),search);
 s.discovery.movement.selected="a";s.actions=[deliver,{type:"discoveryFinishRover",rover:"a"},{type:"discoveryEndMovement"}];assert.equal(pick(s),deliver);
});
test("Discovery bot buys the first replacement Rover before unnecessary spending when none exist",()=>{
 const s=fixture({phase:"action",kind:"new-horizons"});s.discovery.rovers={};s.discovery.missions={};
 s.discovery.depots[home.corners[0]].cargo=[{id:"colonist",kind:"colonist"}];
 const rover={type:"buildDiscoveryRover",vertex:home.corners[0],edge:home.sides[0]};
 s.actions=[{type:"end"},{type:"road",edge:home.sides[1]},rover];assert.equal(pick(s),rover);
});
test("Actual New Horizons bots settle and finish 3-player game with exact command replay",()=>{
 const config={gameType:"discovery",scenarioId:"new-horizons",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027},draw=seeded(203),random=seeded(25);
 let s=createIsolatedV6(config,draw),memory=emptyTurn(),previous=s.active;
 for(let i=0;i<1500&&s.phase!=="finished";i++){
   const actor=decision(s);
   if(previous!==s.active){memory=emptyTurn();previous=s.active;}
   const v=project(s,actor),a=chooseDiscoveryBot(v,actor,"Medium",memory,()=>random(100000)/100000);
   assert.ok(a);s=step(s,{version:6,id:"c"+s.revision,revision:s.revision,actor,action:a},draw);memory=advance(memory,a);
 }
 assert.equal(s.phase,"finished");assert.ok(s.players[s.winner].points>=8);
 assert.deepEqual(replay(s),s);
});
