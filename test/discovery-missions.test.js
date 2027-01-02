import test from "node:test";
import assert from "node:assert/strict";
import {compileSlots} from "../src/board.js";
import {createIsolatedV6,legal,step} from "../src/rules/engine.js";
import {seeded} from "./scenario.js";
import {graph6,map6,openEdge,adjacentEdges,unknownAt,settledCount} from "../src/rules/discovery/geometry.js";
import {cargoToken,placeRover} from "../src/rules/discovery/movement.js";
import {missionTracks,missionPoints,missionBreakdown,advanceMission,missionActions,missionStep,
 endMissionMovement,missionProduction,meteoriteStock,MISSION_MILESTONES} from "../src/rules/discovery/missions.js";
import {pirateActions,pirateStep,beginPiratePlacement,pirateMoveTribute,payPirateTribute} from "../src/rules/discovery/pirate.js";
const graph=compileSlots(Array.from({length:12},(_,i)=>[2*i,0]));
const [home,blocked,sea,field,outpost,driveNorth,driveSouth,intelNorth,intelSouth,licenseNorth,licenseSouth,control]=graph.tiles;
const publicGeometry={regions:{[home.id]:"home"},pirateExcluded:[blocked.id,control.id],
 missionControl:{tile:control.id,vertices:[control.corners[0],control.corners[3]]}};
const map={graph,public:publicGeometry};
const edge=t=>t.sides[0];
const random=ns=>n=>{assert.ok(ns.length,"Unexpected random draw");const z=ns.shift();assert.ok(Number.isInteger(z)&&z>=0&&z<n);return z;};
const hand=(P=0)=>({P,M:0,O:0,F:0,W:0});
function setup(seats=3){
 const sites={
  [field.id]:{kind:"meteorite-field",index:1,meteorite:null},
  [outpost.id]:{kind:"pirate-outpost",number:8,crews:[]},
  [driveNorth.id]:{kind:"research-station",region:"north",benefit:"drive",crews:[]},
  [driveSouth.id]:{kind:"research-station",region:"south",benefit:"drive",crews:[]},
  [intelNorth.id]:{kind:"research-station",region:"north",benefit:"intelligence",index:5,crews:[]},
  [intelSouth.id]:{kind:"research-station",region:"south",benefit:"intelligence",index:4,crews:[]},
  [licenseNorth.id]:{kind:"research-station",region:"north",benefit:"exchange",crews:[]},
  [licenseSouth.id]:{kind:"research-station",region:"south",benefit:"exchange",crews:[]},
 };
 const s={config:{seats,fair:false},phase:"movement",players:Array.from({length:seats},(_,id)=>({id,hand:hand(),losses:0})),
  buildings:{},tiles:graph.tiles.map(t=>({id:t.id,region:t.id===home.id?"home":"transit",
   resource:t.id===home.id?"P":sites[t.id]?.kind??"open",number:t.id===home.id?6:null})),
  discovery:{serial:0,rovers:{a:{id:"a",owner:0,edge:edge(outpost),remaining:4,cargo:[]},
   b:{id:"b",owner:1,edge:edge(sea),remaining:4,cargo:[]},
   c:{id:"c",owner:2,edge:edge(sea),remaining:4,cargo:[]}},
   depots:{},sites,missions:missionTracks(seats,["liberation","recovery","innovation"]),
   credits:Array(seats).fill(2),pirate:{owner:null,hex:null},meteoriteSupply:meteoriteStock(seats),prototypeSupply:seats>4?36:24,prototypeDelivered:0,
   benefits:Array.from({length:seats},()=>({drive:0,exchange:0,intelligence:[]})),
   movement:{actor:0,selected:"a",finished:[],searchUsed:false}}};
 return s;
}
const action=(s,type,match=()=>true,actor=0)=>missionActions(s,actor,map).find(a=>a.type===type&&match(a));
const mission=(s,type,match,draw=random([]),actor=0)=>{
 const a=action(s,type,match,actor);assert.ok(a,"Missing "+type);missionStep(s,actor,a,map,draw);return a;
};
const pirate=(s,type,match,draw=random([]),actor=0)=>{
 const a=pirateActions(s,actor,map).find(a=>a.type===type&&match(a));assert.ok(a,"Missing "+type);
 pirateStep(s,actor,a,map,draw);return a;
};
test("mission milestones, earliest arrival ties, and cap match all printed tracks",()=>{
 const s=setup(6),d=s.discovery;
 assert.deepEqual(MISSION_MILESTONES,{liberation:[0,1,1,2,2,2,3,3],recovery:[0,1,1,2,2,2,3,3],innovation:[0,1,1,2,2,3,3]});
 assert.equal(missionPoints(s,0),0);
 advanceMission(s,"recovery",2);advanceMission(s,"recovery",0);
 assert.equal(d.missions.recovery.leader,2);
 assert.equal(missionPoints(s,2),2);assert.equal(missionPoints(s,0),1);
 advanceMission(s,"recovery",0);
 assert.equal(d.missions.recovery.leader,0);
 advanceMission(s,"recovery",0,999);
 assert.equal(d.missions.recovery.positions[0],7);
 assert.equal(missionPoints(s,0),4);
 advanceMission(s,"recovery",2,999);
 assert.equal(d.missions.recovery.leader,0);
 const previous=structuredClone(d.missions.recovery);
 assert.equal(advanceMission(s,"recovery",2),false);
 assert.deepEqual(d.missions.recovery,previous);
 advanceMission(s,"innovation",0,6);
 assert.deepEqual(missionBreakdown(s,0).innovation,{position:6,base:3,leader:true,points:4});
});
test("Recovery search is once before/between explicit Rover movements; even zero MP collection/delivery is legal",()=>{
 const s=setup(),d=s.discovery,r=d.rovers.a;assert.equal(action(s,"discoverySearch"),undefined);
 d.movement.selected=null;
 mission(s,"discoverySearch",()=>true,random([0]));
 assert.equal(d.meteoriteSupply,5);assert.ok(d.sites[field.id].meteorite);
 assert.equal(d.lastSearch.tile,field.id);assert.equal(action(s,"discoverySearch"),undefined);
 assert.throws(()=>missionStep(s,0,{type:"discoverySearch"},map,random([])));
 d.movement.selected="a";r.edge=edge(field);r.remaining=0;
 r.cargo.push({id:"crew",kind:"crew"});assert.equal(action(s,"discoveryCollectMeteorite"),undefined);
 r.cargo=[];r.inTransit=true;assert.equal(action(s,"discoveryCollectMeteorite"),undefined);r.inTransit=false;
 r.edge=edge(field);const cargo=d.sites[field.id].meteorite;
 mission(s,"discoveryCollectMeteorite");assert.deepEqual(r.cargo,[cargo]);assert.equal(d.sites[field.id].meteorite,null);
 r.edge=control.sides[1];assert.equal(action(s,"discoveryDeliverCargo"),undefined);
 r.edge=edge(control);mission(s,"discoveryDeliverCargo");
 assert.equal(d.meteoriteSupply,6);assert.deepEqual(r.cargo,[]);
 assert.equal(d.missions.recovery.positions[0],1);assert.equal(missionPoints(s,0),2);
});
test("A missed, hidden, Pirate-blocked, occupied or exhausted Meteorite search consumes the roll without spawn",()=>{
 for(const reason of ["miss","hidden","pirate","occupied","exhausted"]){
  const s=setup(6),d=s.discovery;d.movement.selected=null;
  const site=d.sites[field.id];let die=0;
  if(reason==="miss")die=1;
  if(reason==="hidden")s.tiles.find(t=>t.id===field.id).resource="unknown";
  if(reason==="pirate")d.pirate={owner:1,hex:field.id};
  if(reason==="occupied"){site.meteorite={id:"old",kind:"meteorite"};d.meteoriteSupply--;}
  if(reason==="exhausted")d.meteoriteSupply=0;
  const count=d.meteoriteSupply,existing=site.meteorite;
  mission(s,"discoverySearch",()=>true,random([die]));
  assert.equal(d.lastSearch.tile,null,reason);assert.equal(site.meteorite,existing);
  assert.equal(d.meteoriteSupply,count);assert.equal(d.movement.searchUsed,true);
  assert.equal(action(s,"discoverySearch"),undefined);
 }
 assert.equal(meteoriteStock(3),6);assert.equal(meteoriteStock(4),6);
 assert.equal(meteoriteStock(5),8);assert.equal(meteoriteStock(6),8);
});
test("Three committed Crews trigger end-phase capture; higher contributing count breaks equal total and hero returns exactly one Crew",()=>{
 const s=setup(6),d=s.discovery,r=d.rovers.a,site=d.sites[outpost.id];
 site.crews=[{owner:1,id:"other"}];r.cargo=[{id:"crew-0",kind:"crew"},{id:"crew-1",kind:"crew"}];
 mission(s,"discoveryDeployCrew",a=>a.cargo==="crew-0");
 mission(s,"discoveryDeployCrew",a=>a.cargo==="crew-1");
 assert.equal(site.crews.length,3);assert.equal(site.kind,"pirate-outpost");
 assert.equal(s.tiles.find(t=>t.id===outpost.id).number,null);
 assert.deepEqual(d.credits,[2,2,2,2,2,2]);assert.equal(d.missions.liberation.positions[0],0);
 r.cargo.push({id:"cannot-deploy",kind:"crew"});
 assert.equal(action(s,"discoveryDeployCrew"),undefined);r.cargo=[];
 endMissionMovement(s,0,random([3,4])); // 4+2 == 5+1
 assert.equal(site.kind,"mint");assert.equal(site.captured,true);
 assert.equal(s.tiles.find(t=>t.id===outpost.id).number,8);
 assert.deepEqual(d.credits,[4,4,2,2,2,2]);assert.equal(d.missions.liberation.positions[0],2);
 assert.equal(d.missions.liberation.positions[1],1);assert.equal(d.missions.liberation.leader,0);
 assert.equal(site.crews.filter(c=>c.owner===0).length,1);assert.equal(site.crews.filter(c=>c.owner===1).length,1);
 assert.equal(d.lastCaptures[0].hero,0);assert.deepEqual(d.lastCaptures[0].participants,[0,1]);
 const balances=[...d.credits];endMissionMovement(s,0,random([]));assert.deepEqual(d.credits,balances);
 assert.equal(d.lastCaptures.length,0);
 // Future movement phase: only an owner's remaining Crew can be recovered.
 d.movement={actor:0,selected:"a",finished:[],searchUsed:false};
 r.remaining=0;r.cargo=[{id:"full-meteorite",kind:"meteorite"}];
 assert.equal(action(s,"discoveryRecoverCrew"),undefined,"large cargo fills hold");r.cargo=[];
 mission(s,"discoveryRecoverCrew");
 assert.equal(r.cargo.length,1);assert.equal(r.cargo[0].kind,"crew");
 assert.equal(action(s,"discoveryRecoverCrew"),undefined);
 s.buildings[outpost.corners[0]]={kind:"habitat",owner:0};
 d.depots[outpost.corners[1]]={owner:1,cargo:[]};
 assert.deepEqual(missionProduction(s,8,map),[2,2,0,0,0,0]);assert.deepEqual(missionProduction(s,7,map),[0,0,0,0,0,0]);
});
test("Equal contributing counts and totals reroll only tied participants; deterministic replay identical",()=>{
 const original=setup(),site=original.discovery.sites[outpost.id];
 site.crews=[{owner:0,id:"a0"},{owner:1,id:"b0"},{owner:2,id:"c0"}];
 const a=structuredClone(original),b=structuredClone(original);
 for(const s of [a,b])endMissionMovement(s,0,random([4,4,1,0,5]));
 assert.deepEqual(a,b);assert.equal(a.discovery.lastCaptures[0].hero,1);
 assert.deepEqual(a.discovery.lastCaptures[0].rolls.map(x=>x.actor),[0,1,2,0,1]);
 assert.equal(a.discovery.missions.liberation.leader,1);
 assert.equal(a.discovery.sites[outpost.id].crews.some(c=>c.owner===1),false);
});
test("Multiple end-of-movement captures resolve once in third-Crew commitment order",()=>{
 const s=setup(),d=s.discovery;
 // Two completed commitments under an actual immutable lattice, with the
 // later-iterated tile having received its third Crew first.
 d.sites[outpost.id].crews=[{owner:0,id:"x0"},{owner:0,id:"x1"},{owner:1,id:"x2"}];
 d.sites[outpost.id].captureOrder=8;
 d.sites[sea.id]={kind:"pirate-outpost",number:6,captureOrder:2,crews:[{owner:0,id:"y0"},{owner:0,id:"y1"},{owner:2,id:"y2"}]};
 s.tiles.find(t=>t.id===sea.id).resource="pirate-outpost";
 endMissionMovement(s,0,random([5,1,5,1]));
 assert.deepEqual(d.lastCaptures.map(e=>e.tile),[sea.id,outpost.id]);
 assert.deepEqual(d.credits,[6,4,4]);assert.deepEqual(d.missions.liberation.positions,[4,1,1]);
 assert.equal(d.sites[sea.id].kind,"mint");assert.equal(d.sites[outpost.id].kind,"mint");
});
test("Pathological deterministic capture tie stream uses bounded decisive reroll rather than hanging",()=>{
 const s=setup();s.discovery.sites[outpost.id].crews=[{owner:0,id:"a0"},{owner:1,id:"b0"},{owner:2,id:"c0"}];
 endMissionMovement(s,0,()=>0);
 const {hero,rolls}=s.discovery.lastCaptures[0];assert.ok(Number.isInteger(hero));
 assert.equal(rolls.length,65*3);
 const decisive=rolls.slice(-3),max=Math.max(...decisive.map(r=>r.die));
 assert.equal(decisive.filter(r=>r.die===max).length,1);
});
test("Research Station permanent Crew assignment unlocks both region benefits and one Prototype per site",()=>{
 const s=setup(),d=s.discovery,r=d.rovers.a;
 // One other own future Rover receives the immediate drive entitlement.
 d.rovers.z={id:"z",owner:0,edge:edge(sea),remaining:4,cargo:[]};
 const assign=tile=>{
   r.edge=edge(tile);r.cargo=[{id:"crew-"+tile.id,kind:"crew"}];
   mission(s,"discoveryAssignCrew",a=>a.tile===tile.id);assert.equal(r.cargo[0].kind,"prototype");
   assert.equal(d.sites[tile.id].crews[0].owner,0);
   r.cargo.push({id:"another",kind:"crew"});
   assert.equal(action(s,"discoveryAssignCrew",a=>a.tile===tile.id),undefined,"same player/site cannot repeat");
   const before=structuredClone(s);assert.throws(()=>missionStep(s,0,{type:"discoveryAssignCrew",rover:"a",cargo:"another",tile:tile.id},map,random([])));assert.deepEqual(s,before);
 };
 assign(driveNorth);assert.equal(d.benefits[0].drive,1);assert.equal(r.remaining,5);assert.equal(d.rovers.z.remaining,5);
 assign(driveSouth);assert.equal(d.benefits[0].drive,2);assert.equal(r.remaining,6);assert.equal(d.rovers.z.remaining,6);
 assign(intelNorth);assert.deepEqual(d.benefits[0].intelligence,[5]);
 assign(intelSouth);assert.deepEqual(d.benefits[0].intelligence,[4,5]);
 assign(licenseNorth);assign(licenseSouth);assert.equal(d.benefits[0].exchange,2);
 assert.equal(d.prototypeSupply,18);
 r.edge=edge(control);r.cargo=[{id:"prototype-1",kind:"prototype"},{id:"prototype-2",kind:"prototype"}];r.remaining=0;
 mission(s,"discoveryDeliverCargo",a=>a.cargo==="prototype-1");mission(s,"discoveryDeliverCargo",a=>a.cargo==="prototype-2");
 assert.equal(d.missions.innovation.positions[0],2);assert.equal(d.prototypeDelivered,2);assert.equal(d.sites[driveNorth.id].crews.length,1);
 assert.equal(r.cargo.length,0);
});
test("Station assignment replaces exactly one Crew in a fully occupied two-small-slot hold",()=>{
 const s=setup(),d=s.discovery,r=d.rovers.a;r.edge=edge(driveNorth);r.cargo=[{id:"one",kind:"crew"},{id:"two",kind:"crew"}];
 mission(s,"discoveryAssignCrew",a=>a.tile===driveNorth.id&&a.cargo==="two");
 assert.deepEqual(r.cargo.map(c=>c.kind),["crew","prototype"]);assert.equal(r.cargo[0].id,"one");
 assert.equal(d.sites[driveNorth.id].crews[0].id,"two");
});
test("Exhausted Prototype supply produces no assignment action",()=>{
 const s=setup(),d=s.discovery,r=d.rovers.a;d.prototypeSupply=0;r.edge=edge(driveNorth);r.cargo=[{id:"crew",kind:"crew"}];
 assert.equal(action(s,"discoveryAssignCrew"),undefined);
});
test("Space Pirate placement excludes home adjacency, existing Pirate and frame; fair target choice and exact theft",()=>{
 const s=setup(),d=s.discovery;
 d.rovers.b.edge=edge(sea);d.rovers.c.edge=edge(field);s.players[1].hand=hand(2);s.players[2].losses=3;
 d.pirate={owner:2,hex:field.id};s.phase="discard";s.config.fair=true;
 assert.ok(beginPiratePlacement(s,0,"action",map));assert.equal(s.phase,"discoveryPirate");
 const actions=pirateActions(s,0,map);
 assert.ok(actions.length);assert.ok(actions.every(a=>a.tile===sea.id&&a.victim===1));
 assert.deepEqual(pirateActions(s,1,map),[]);
 assert.throws(()=>pirateStep(s,0,{type:"discoveryPirate",tile:blocked.id,victim:null},map,random([])));
 pirate(s,"discoveryPirate",()=>true,random([1]));
 assert.equal(s.players[1].hand.P,1);assert.equal(s.players[0].hand.P,1);assert.equal(s.players[1].losses,1);
 assert.equal(d.pirate.hex,sea.id);assert.equal(d.pirate.owner,0);assert.equal(s.phase,"action");
 assert.equal(d.pirate.pending,undefined);
});
test("Credit theft only when victim has no resource; activation removes unattended Meteorite",()=>{
 const s=setup(),d=s.discovery;
 d.rovers.b.edge=edge(field);d.rovers.c.edge=edge(field);
 d.sites[field.id].meteorite={id:"meteorite-test",kind:"meteorite"};d.meteoriteSupply=5;
 assert.ok(beginPiratePlacement(s,0,"action",map));
 pirate(s,"discoveryPirate",a=>a.tile===field.id&&a.victim===1);
 assert.equal(d.credits[1],1);assert.equal(d.credits[0],3);assert.equal(s.players[1].losses,1);
 assert.equal(d.sites[field.id].meteorite,null);assert.equal(d.meteoriteSupply,6);
});
test("Tribute once per Rover on entering/leaving/circling, no owner charge, failed payment atomic",()=>{
 const s=setup(),d=s.discovery,r=d.rovers.a;
 d.pirate={owner:1,hex:sea.id};r.edge=edge(outpost);
 assert.equal(pirateMoveTribute(s,0,r,edge(sea),map),1);
 assert.equal(payPirateTribute(s,0,r,edge(sea),map),1);assert.equal(d.credits[0],1);
 r.edge=edge(sea);assert.equal(payPirateTribute(s,0,r,sea.sides[1],map),0);
 assert.equal(payPirateTribute(s,0,r,edge(field),map),0);assert.equal(d.credits[0],1);
 r.tributePaid=false;assert.equal(pirateMoveTribute(s,0,r,edge(field),map),1);
 d.credits[0]=0;assert.throws(()=>payPirateTribute(s,0,r,edge(field),map));assert.equal(r.tributePaid,false);
 d.pirate.owner=0;assert.equal(pirateMoveTribute(s,0,r,edge(field),map),0);
});
test("Chase only an unmoved selected eligible Rover, once; benefits change exact die faces; successful placement resumes movement",()=>{
 const s=setup(),d=s.discovery,r=d.rovers.a;
 d.pirate={owner:1,hex:sea.id};r.edge=edge(sea);
 d.benefits[0].intelligence=[5];
 pirate(s,"discoveryChasePirate",()=>true,random([3])); // 4 fails with only north 5
 assert.equal(d.lastChase.success,false);assert.equal(s.phase,"movement");assert.equal(pirateActions(s,0,map).length,0);
 r.chased=false;r.moved=true;assert.equal(pirateActions(s,0,map).length,0);
 r.moved=false;d.benefits[0].intelligence=[4,5];
 pirate(s,"discoveryChasePirate",()=>true,random([3]));
 assert.equal(d.lastChase.success,true);assert.equal(s.phase,"discoveryPirate");
 assert.equal(d.pirate.pending.resume,"movement");
 pirate(s,"discoveryPirate",a=>a.victim===null);
 assert.equal(s.phase,"movement");assert.equal(d.movement.selected,"a");assert.equal(r.chased,true);
 assert.equal(d.pirate.owner,0);
});
test("Disabled Pirate profile has no pirate placement, chase, or tribute",()=>{
 const s=setup();s.discovery.pirate=null;
 assert.equal(beginPiratePlacement(s,0,"action",map),false);
 assert.deepEqual(pirateActions(s,0,map),[]);
 assert.equal(pirateMoveTribute(s,0,s.discovery.rovers.a,edge(sea),map),0);
});

test("Revealing a Drive Upgrade station permits Crew assignment but cannot resume the stopped Rover",()=>{
 let s=createIsolatedV6({gameType:"discovery",scenarioId:"research-partnerships",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027},seeded(271));
 const send=(a,draw=()=>0)=>s=step(s,{version:6,id:"drive-reveal-"+s.revision,actor:s.active,revision:s.revision,action:a},draw);
 const act=(type,pred=()=>true)=>{const a=legal(s,s.active).find(x=>x.type===type&&pred(x));assert.ok(a,type);return a;};
 const draw=seeded(78);while(s.phase!=="roll")send(legal(s,s.active)[0],draw);
 const actor=s.active,g=graph6(s),map=map6(s),d=s.discovery,r=Object.values(d.rovers).find(r=>r.owner===actor);
 const target=Object.keys(g.edges).find(e=>openEdge(s,g,e)&&unknownAt(s,g,e).some(t=>d.privateFog[map.public.regions[t]].faces.some(f=>f.benefit==="drive"))&&adjacentEdges(g,e).some(k=>openEdge(s,g,k)));
 assert.ok(target);const tile=unknownAt(s,g,target).find(t=>d.privateFog[map.public.regions[t]].faces.some(f=>f.benefit==="drive")),pool=d.privateFog[map.public.regions[tile]];
 const index=pool.faces.findIndex(f=>f.benefit==="drive");pool.faces.push(...pool.faces.splice(index,1));
 r.edge=adjacentEdges(g,target).find(e=>openEdge(s,g,e));r.cargo=[cargoToken(d,"crew")];
 const other=placeRover(s,actor,Object.keys(g.edges).find(e=>e!==target&&e!==r.edge&&openEdge(s,g,e)&&settledCount(s,e)===0),[]);
 s.phase="action";send(act("end"));send(act("discoverySelectRover",a=>a.rover===r.id));send(act("discoveryMove",a=>a.to===target));
 if(s.discovery.pendingReveal)send(act("discoveryReveal",a=>a.tile===tile));
 assert.equal(s.discovery.sites[tile].benefit,"drive");
 assert.equal(s.discovery.rovers[r.id].remaining,0);assert.equal(s.discovery.rovers[r.id].revealStopped,true);
 send(act("discoveryAssignCrew",a=>a.tile===tile));
 assert.equal(s.discovery.benefits[actor].drive,1);
 assert.equal(s.discovery.rovers[r.id].remaining,0);assert.equal(s.discovery.rovers[other].remaining,5);
 assert.ok(!legal(s,actor).some(a=>a.type==="discoveryMove"||a.type==="discoveryBoost"));
 send(act("discoverySelectRover",a=>a.rover===other));assert.equal(s.discovery.rovers[other].remaining,5);
});

test("Three Crews from a sole liberator earn automatic hero with no random draw",()=>{
 const s=setup(),d=s.discovery,site=d.sites[outpost.id];
 site.crews=[{owner:0,id:"a0"},{owner:0,id:"a1"},{owner:0,id:"a2"}];
 endMissionMovement(s,0,random([]));
 assert.equal(site.kind,"mint");assert.equal(site.crews.length,2);
 assert.deepEqual(d.credits,[4,2,2]);assert.deepEqual(d.missions.liberation.positions,[2,0,0]);
 assert.equal(d.lastCaptures[0].hero,0);assert.deepEqual(d.lastCaptures[0].participants,[0]);
 assert.deepEqual(d.lastCaptures[0].rolls,[]);
});
