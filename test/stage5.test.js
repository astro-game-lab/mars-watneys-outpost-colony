import test from "node:test";
import assert from "node:assert/strict";
import {create,legal,step,project,inventory} from "../src/rules/engine.js";
import {installSpatial,geometry,placements} from "../src/rules/frontier.js";
import {distance,trail} from "../src/rules/territory.js";
import {projects} from "../src/rules/projects.js";
import {score,types} from "../src/rules/world.js";
import {spatial} from "../src/spatial.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const init=(seats=4,project=false)=>create({seats,mode:"fixed",gameType:"frontier",scenarioId:project?"great-projects":"pirate-territory",mapRevision:2025},seeded(4));
const run=(s,action,draw=()=>0)=>step(s,{actor:s.active,id:"x"+s.revision,version:2,revision:s.revision,action},draw);
function fund(s,id,k,n){s.bank[k]-=n;s.players[id].hand[k]+=n;}
function connect(s,id){
 const g=geometry(s),l=s.fleet.lanes[id];
 while(trail(g,l).tip!==l.fort){
   const e=trail(g,l).next.find(e=>!(e in s.rovers));assert.ok(e);
   l.line.push(e);s.rovers[e]=id;
 }
 return l;
}
for(const seats of [3,4,5,6])test("fixed convoy, coast, shortest route and omitted locations "+seats,()=>{
 const s=init(seats),g=geometry(s),lanes=s.fleet.lanes;
 assert.equal(s.pirate,null);assert.equal(s.army,null);assert.equal(s.route,null);
 assert.equal(s.deck.filter(k=>k==="guardian").length,seats===3?14:seats===4?19:25);
 assert.ok(!s.deck.includes("point"));
 assert.equal(lanes.length,seats);
 if(seats===3||seats===5)assert.ok(!lanes.some(l=>l.color===(seats===3?"white":"purple")));
 for(const [i,l] of lanes.entries()){
   assert.equal(s.buildings[l.start].owner,i);assert.equal(s.rovers[l.line[0]],i);
   assert.equal(inventory(s,i).habitat,3);assert.equal(s.buildings[l.fort],undefined);
   assert.equal(l.lairs,3);assert.equal(s.players[i].points,1);
   s.phase="action";
   const t=trail(g,l);
   assert.ok(placements(s,i,"rover").some(a=>t.next.includes(a.edge)));
   assert.ok(placements(s,i,"road").every(a=>g.edges[a.edge].ends.every(v=>g.initial.includes(v))));
   const trial=structuredClone(s),path=connect(trial,i);
   assert.equal(path.line.length,distance(g,l.beach)[l.start]+distance(g,l.fort)[l.beach]);
   assert.ok(trail(g,path).reached);
   for(const k of types)fund(trial,i,k,1);
   trial.active=i;
   assert.ok(legal(trial,i).some(a=>a.vertex===l.beach));
   assert.ok(!legal(trial,i).some(a=>a.vertex===l.fort));
 }
 const markers=g.markers.filter(m=>m.type==="convoy");
 assert.equal(markers.length,14);
 assert.equal(markers[0].at,s.travel);
 for(let i=0;i<14;i++){
   s.phase="roll";s.fleet.position=i;s.travel=markers[i].at;
   const a=run(s,{type:"roll"},()=>1);
   assert.equal(a.travel,markers[(i+2)%14].at);assert.equal(a.fleet.raid.power,2);
   assert.equal(a.fleet.raid.safe,markers[(i+2)%14].skip);
 }
});
test("convoy before seven, forced random losses, tie, reward, resume and safe cell",()=>{
 for(const power of [0,2,3]){
   const s=init(6),g=geometry(s),m=g.markers.filter(m=>m.type==="convoy")[2];
   s.phase="roll";s.buildings={};const v=g.tiles.find(t=>t.id===m.at).corners[0];
   s.buildings[v]={owner:1,kind:"base"};fund(s,1,"M",9);
   const l=connect(s,1);l.armour=l.line.slice(0,power);
   const tape=[4,1,0,0];let out=run(s,{type:"roll"},()=>tape.shift());
   assert.deepEqual(out.dice,[5,2]);assert.equal(out.players[1].losses,0);
   assert.equal(out.players[1].hand.M,power?9:7);
   assert.equal(project(out,0).log,undefined);assert.equal(project(out,0).players[1].hand,undefined);
   if(power===3){
     assert.equal(out.phase,"hub");assert.deepEqual(legal(out,0),[]);
     out=step(JSON.parse(JSON.stringify(out)),{actor:1,version:2,revision:1,id:"reward",action:{type:"hub",resource:"O"}});
     assert.equal(out.players[1].hand.O,1);assert.equal(out.owed[1],5);
   }
   assert.equal(out.phase,power?"discard":"pirate");
   s.fleet.position=1;s.travel=g.markers.filter(m=>m.type==="convoy")[1].at;
   assert.deepEqual(run(s,{type:"roll"},()=>1).fleet.raid.results,[]);
 }
});
test("seven can skip, Fair targets only minimum, no phantom or forced theft loss",()=>{
 const s=init();s.phase="pirate";s.resume="action";
 for(const i of [1,2])fund(s,i,"M",1);
 s.players[2].losses=1;
 assert.deepEqual(legal(s,0).map(a=>a.victim),[null,1]);
 assert.throws(()=>run(s,{type:"pirate",victim:2}));
 const skip=run(s,legal(s,0)[0]);assert.equal(skip.players[1].losses,0);assert.equal(skip.phase,"action");
 const got=run(s,legal(s,0)[1]);assert.equal(got.players[1].losses,1);assert.equal(got.players[0].hand.M,1);
 s.config.fair=false;assert.deepEqual(legal(s,0).map(a=>a.victim),[null,1,2]);
});
test("Guardian consumes one card and converts in order. Siege removes nearest one or two",()=>{
 let s=init();s.phase="action";s.turn=2;const l=connect(s,0);
 s.players[0].cards.push({turn:0,kind:"guardian"});
 s=run(s,{type:"guardian"});assert.deepEqual(s.fleet.lanes[0].armour,[l.line[0]]);
 assert.equal(s.phase,"action");assert.deepEqual(s.players[0].cards,[]);assert.equal(s.army,null);
 for(const die of [1,2]){
   const out=run(s,{type:"end"},()=>die-1);
   assert.equal(out.fleet.battle.die,die);assert.equal(out.fleet.battle.lost,die);
   for(const e of l.line.slice(-die))assert.ok(!(e in out.rovers));
   assert.deepEqual(out.fleet.lanes[0].line,l.line.slice(0,-die));
 }
});
test("third victory restores Habitat, last rescue removes convoy, upgrade and immediate own win",()=>{
 let s=init(5);s.phase="action";s.role="primary";s.primary=0;
 const l=connect(s,0);l.armour=l.line.slice(0,3);
 for(const other of s.fleet.lanes.slice(1))other.lairs=0;
 for(let i=2;i>=0;i--){
   s.active=0;s.role="primary";s=run(s,{type:"end"});
   assert.equal(s.fleet.lanes[0].lairs,i);
   if(i)assert.equal(s.buildings[l.fort],undefined);
 }
 assert.equal(s.travel,null);assert.equal(s.buildings[l.fort].kind,"habitat");
 s.active=0;s.role="primary";fund(s,0,"F",2);fund(s,0,"W",3);
 s=run(s,{type:"base",vertex:l.fort});assert.equal(s.buildings[l.fort].kind,"base");
 for(const v of geometry(s).initial.slice(2,7))s.buildings[v]={owner:0,kind:"base"};
 s.fleet.lanes[0].lairs=1;score(s,geometry(s));assert.notEqual(s.phase,"finished");
 s.fleet.lanes[0].lairs=0;score(s,geometry(s));assert.equal(s.winner,0);
});
const recipes=["MMMPF","PPPOF","MPOOO","FFFWW","MFWWW","PPPOF","MPOOO"];
function qualify(s,id){
 const g=geometry(s),marker=projects[id].marker;
 const build=(v,kind="base")=>s.buildings[v]={owner:0,kind};
 if(marker)build(g.markers.find(m=>m.type===marker).at,"habitat");
 else if(id===3){
   const start=g.edges[s.stations[0].edge].ends[0];build(start);
   function walk(v,n){
     if(!n)return true;
     for(const e of g.incident[v]){
       if(e in s.roads)continue;
       s.roads[e]=0;
       if(walk(g.edges[e].ends.find(w=>w!==v),n-1))return true;
       delete s.roads[e];
     }
   }
   walk(start,5);
 }else g.initial.slice(0,id===4?3:2).forEach(v=>build(v));
 score(s,g);
}
for(const [id,recipe] of recipes.entries())test(projects[id].name+" free exclusive reservation, recipe and all four levels",()=>{
 let s=init(6,true);s.phase="action";s.role="primary";s.primary=0;
 assert.ok(Object.isFrozen(projects[id].cost));assert.equal(s.travel,null);
 assert.ok(!legal(s,0).some(a=>a.type==="reserve"));
 qualify(s,id);
 const a={type:"reserve",project:id};
 s=run(s,a);assert.deepEqual(project(s,1).projects[0],{id,level:0});
 assert.throws(()=>run(s,a));assert.ok(!legal(s,0).some(a=>a.type==="reserve"||a.type==="construct"));
 const clone=structuredClone(s);clone.active=1;
 for(const b of Object.values(clone.buildings))b.owner=1;
 for(const e of Object.keys(clone.roads))clone.roads[e]=1;
 score(clone,geometry(clone));assert.throws(()=>run(clone,a));
 for(const k of recipe)fund(s,0,k,4);
 for(let level=1;level<=4;level++){
   const cmd={type:"construct",project:id,level};
   s=run(s,cmd);assert.equal(s.projects[0].level,level);assert.throws(()=>run(s,cmd));
 }
 assert.equal(s.winner,0);assert.equal(s.turn,0);assert.equal(s.phase,"finished");
 assert.ok(types.every(k=>s.players[0].hand[k]===0));
});
test("Project initial exclusions, no travel, strict higher-level win and small territory reward",()=>{
 const s=init(4,true),g=geometry(s);s.phase="initialHabitat";
 for(const m of g.markers.filter(m=>["wall","excluded","bridge"].includes(m.type)))assert.ok(!legal(s,0).some(a=>a.vertex===m.at));
 s.phase="pirate";assert.ok(legal(s,0).every(a=>a.piece==="land"));
 s.phase="action";for(const v of g.initial.slice(0,5))s.buildings[v]={owner:0,kind:"base"};
 s.projects[0]={id:0,level:1};s.projects[1]={id:1,level:1};score(s,g);assert.equal(s.phase,"action");
 s.projects[0].level=2;score(s,g);assert.equal(s.winner,0);
});
test("satellite bonus once per player, independent of other builders and multiple sites",()=>{
 let s=init(4,true);const g=geometry(s);
 const main=g.tiles.find(t=>t.corners.some(v=>g.initial.includes(v))&&t.kind==="land").region;
 const tile=g.tiles.find(t=>t.kind==="land"&&t.region!==main);
 const v=tile.corners[0],w=tile.corners[3];
 s.phase="action";
 for(const vertex of [v,w]){
   s.rovers[g.incident[vertex][0]]=0;
   for(const k of ["P","M","O","F"])fund(s,0,k,1);
   s=run(s,{type:"habitat",vertex});
   assert.deepEqual(s.territories[0].bonus,[tile.region]);
 }
 assert.equal(s.players[0].points,3);
});
test("moving the last vessel retains armour and never allows a fork",()=>{
 const s=init(4);s.phase="action";
 const l=s.fleet.lanes[0],g=geometry(s);
 l.armour=[l.line[0]];
 const action=legal(s,0).find(a=>a.type==="moveRover");
 assert.ok(action);
 const moved=run(s,action);
 assert.deepEqual(moved.fleet.lanes[0].armour,[action.edge]);
 assert.equal(moved.rovers[action.from],undefined);
 assert.ok(!legal(moved,0).some(a=>a.type==="moveRover"));
 connect(s,0);
 const options=placements(s,0,"rover");
 assert.ok(options.every(a=>g.edges[a.edge].ends.every(v=>g.initial.includes(v))));
});
test("Project prerequisites are distinct, exact-cost commands are atomic and secondary victory ends play",()=>{
 const s=init(6,true),g=geometry(s);s.phase="action";
 const marker=g.markers.find(m=>m.type==="beacon");
 s.buildings[marker.at]={owner:0,kind:"base"};
 assert.deepEqual(legal(s,0).filter(a=>a.type==="reserve"),[{type:"reserve",project:5}]);
 const small=init(4,true);small.phase="action";qualify(small,2);
 assert.ok(!legal(small,0).some(a=>a.project>=5));
 const qualified=init(6,true);qualified.phase="action";qualify(qualified,3);
 assert.ok(legal(qualified,0).some(a=>a.project===3));
 delete qualified.roads[Object.keys(qualified.roads)[0]];
 assert.ok(!legal(qualified,0).some(a=>a.project===3));
 s.role="secondary";s.active=3;s.primary=0;s.projects[3]={id:1,level:3};
 for(const k of "PPPO")fund(s,3,k,1);
 const action={type:"construct",project:1,level:4},before=structuredClone(s);
 assert.throws(()=>run(s,action));assert.deepEqual(before,s);
 fund(s,3,"F",1);const out=run(s,action);
 assert.equal(out.winner,3);assert.equal(out.active,3);assert.equal(out.turn,0);
 assert.equal(out.phase,"finished");
});
