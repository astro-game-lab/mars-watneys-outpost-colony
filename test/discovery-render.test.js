import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {compileSlots} from "../src/board.js";
import {colors} from "../src/art.js";
import {DISCOVERY_STYLE as S,discoveryFiles,discoveryFile,discoveryPanelChit,benefitBadge,cargoName} from "../src/discovery-art.js";
import {discoverySite,discoveryTileArt,discoveryDeliveryArrow,discoveryDepotArt,layoutDiscoveryCargo,discoveryRoverPositions,discoveryPieceLayout,discoveryOverlay,missionLane,missionProgressGuide} from "../src/discovery-render.js";
const coords=p=>[p.x*45*Math.sqrt(3),p.y*45];
const crew=colors.map((color,i)=>({name:`Player ${i+1}`,color}));
const graph=compileSlots([[0,0],[2,0],[4,0],[1,1],[3,1],[5,1]]);
const [home,water,hide,outpost,research,control]=graph.tiles;
const edge=water.sides[0];
const depot=home.corners[5];
const point=id=>graph.vertices.has(id)?coords(graph.vertices.get(id)):null;
const piece=(kind,id)=>({kind,id});
const fixture=()=>({version:6,config:{seats:3},phase:"moveRovers",tiles:[{id:home.id,resource:"P",number:6},{id:water.id,resource:"open",number:null},{id:hide.id,resource:"unknown",number:null},{id:outpost.id,resource:"pirate-outpost",number:null},{id:research.id,resource:"research-station",number:null},{id:control.id,resource:"mission-control",number:null}],buildings:{[depot]:{owner:0,kind:"depot"}},actions:[{type:"selectRover",rover:"r0"}],discoveryGeometry:{missionControl:{tile:control.id,vertices:[control.corners[0],control.corners[3]]},pirateOutposts:[{tile:hide.id,number:10}],pirateFrame:[-4,0]},discovery:{rovers:{r0:{id:"r0",owner:0,edge,cargo:[piece("crew","c1"),piece("prototype","p1")]},r1:{id:"r1",owner:1,edge,cargo:[piece("colonist","co1")]},r2:{id:"r2",owner:2,edge,cargo:[],inTransit:true}},depots:{[depot]:{owner:0,cargo:[piece("crew","c3"),piece("crew","c2")]}},sites:{[hide.id]:{kind:"pirate-outpost",number:10},[outpost.id]:{kind:"pirate-outpost",number:8,crews:[{owner:0,id:"a"},{owner:1,id:"b"}]},[research.id]:{kind:"research-station",benefit:"intelligence",crews:[{owner:0,id:"c"}]}},missions:{liberation:{positions:[0,2,7],leader:2,steps:7,milestones:[0,1]},recovery:{positions:[1,1,0],steps:6}},pirate:{owner:2,hex:water.id},movement:{actor:0,selected:"r0"}}});
const near=(a,b)=>Math.abs(a-b)<1e-7;
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

test("approved sprite source bytes and existing art paths remain exact",()=>{
  const index=readFileSync(new URL("../docs/discovery-assets.sha256",import.meta.url),"utf8").trim().split("\n");
  assert.equal(discoveryFiles.length,10);assert.equal(index.length,10);
  for(const line of index){const [hash,path]=line.split(/\s+/);assert.ok(discoveryFiles.includes(path));const b=readFileSync(new URL("../"+path,import.meta.url));assert.equal(createHash("sha256").update(b).digest("hex"),hash);assert.equal(b[25],6,"RGBA PNG");}
  assert.equal(discoveryFile("rover"),"assets/rover.svg");assert.equal(discoveryFile("pirate"),"assets/travel.svg");assert.equal(discoveryFile("colonist"),"assets/discovery/colonist.png");assert.equal(discoveryFile("bogus"),null);
  assert.match(discoveryPanelChit("crew"),/assets\/discovery\/crew.png/);assert.equal(cargoName("crew",2),"2 Crew");
});
test("hidden facilities never render from the geometry, private pools or sites; revealed images use 108-unit footprint",()=>{
  const s=fixture();assert.equal(discoverySite(s,hide.id),null);assert.equal(discoveryTileArt(s,hide.id,coords(hide),point,crew),null);
  const art=discoveryTileArt(s,outpost.id,coords(outpost),point,crew);
  assert.match(art.art,/pirate-outpost\.png/);assert.match(art.art,/width="108" height="108"/);assert.doesNotMatch(art.art,/data-number/);assert.match(art.art,/data-owner="0"/);assert.match(art.inspections,/1 Crew · Player 1 · Committed/);
  s.discovery.sites[outpost.id].captured=true;const mint=discoveryTileArt(s,outpost.id,coords(outpost),point,crew);assert.match(mint.art,/mint\.png/);assert.match(mint.art,/data-number="8"/);assert.match(mint.inspections,/Awaiting recovery/);
});
test("research badge and Mission Control vertices have public informational hit targets",()=>{
  const s=fixture();const researchArt=discoveryTileArt(s,research.id,coords(research),point,crew);
  assert.match(researchArt.art,/data-benefit="intelligence"/);assert.match(researchArt.inspections,/Pirate Intelligence/);assert.match(benefitBadge("intel"),/M12 2a10/);assert.match(benefitBadge("license"),/data-benefit="exchange"/);
  const result=discoveryTileArt(s,control.id,coords(control),point,crew,{targets:new Set([control.id])});assert.equal((result.art.match(/mission-delivery-arrow/g)??[]).length,2);assert.equal(result.inspections,"");assert.match(discoveryDeliveryArrow([0,0],[0,-90]),/^M.*L0 -72L/);
  s.discovery.sites[research.id]={kind:"meteorite-field",index:4,meteorite:true};const f=discoveryTileArt(s,research.id,coords(research),point,crew);
  assert.match(f.art,/meteorite-field\.png/);assert.match(f.art,/meteorite\.png/);assert.match(f.inspections,/Search roll 4/);assert.match(f.inspections,/Collect with an adjacent empty Rover/);
});
test("Rover radius and two distinct upright chits, third transit perpendicular; stable order independent of insertion order",()=>{
  const s=fixture(),p=discoveryRoverPositions(s,graph,coords);assert.deepEqual(p.map(r=>r.id),["r0","r1","r2"]);
  assert.ok(p.every(r=>r.radius===14.25));assert.ok(near(distance(p[0].at,p[1].at),32));assert.ok(near(distance(p[2].at,p[0].at),Math.hypot(16,32)));
  const rovers=s.discovery.rovers;s.discovery.rovers={r2:rovers.r2,r1:rovers.r1,r0:rovers.r0};assert.deepEqual(discoveryRoverPositions(s,graph,coords),p);
  const result=discoveryOverlay(s,crew,graph,coords,{seat:0,selection:"r0"});assert.equal((result.art.match(/data-rover=/g)??[]).length,3);assert.match(result.art,/in-transit/);assert.match(result.art,/opacity=".72"/);assert.match(result.hits,/data-id="r0"/);assert.doesNotMatch(result.hits,/data-id="r1"|data-id="r2"/);assert.match(result.inspections,/Rover · Player 2/);
  const observer=discoveryOverlay(s,crew,graph,coords,{seat:null});assert.equal(observer.hits,"");assert.match(observer.art,/data-owner="2"/);assert.match(observer.inspections,/Rover · Player 1/);assert.doesNotMatch(observer.art,/rotate\(/);
});
test("first cargo corner touches main circle, identical rims overlap only each other, distinct types remain separate, collision chooses alternate corner",()=>{
  const at=[100,200],single=layoutDiscoveryCargo(at,S.roverRadius,[piece("colonist","c")]);const [c]=single;
  assert.ok(near(distance(at,c.at),S.roverRadius+S.roverCargoRadius-S.cargoTouch));assert.ok(c.at[0]>at[0]&&c.at[1]<at[1]);assert.equal(c.radius,11.1);
  const stacked=layoutDiscoveryCargo(at,S.roverRadius,[piece("crew","c2"),piece("crew","c1")]);assert.deepEqual(stacked.map(c=>c.id),["c1","c2"]);assert.ok(near(distance(stacked[0].at,stacked[1].at),5));assert.ok(stacked.every(c=>c.quantity===2));
  const mixed=layoutDiscoveryCargo(at,S.depotRadius,[piece("prototype","p"),piece("crew","c")]);assert.ok(distance(mixed[0].at,mixed[1].at)>=27);assert.ok(mixed.every(c=>c.radius===13.5&&c.quantity===1));assert.ok(mixed.every(c=>c.at[1]<at[1]));
  const away=layoutDiscoveryCargo(at,S.roverRadius,[piece("colonist","c")],[{at:c.at,radius:10}]);assert.ok(away[0].at[0]<at[0]);assert.ok(away[0].at[1]<at[1]);
  const s=fixture(),layout=discoveryPieceLayout(s,graph,coords);assert.equal(layout.depots[0].cargoLayout.length,2);assert.ok(layout.rovers.every(r=>Array.isArray(r.cargoLayout)));
  assert.match(discoveryDepotArt(colors[0]),/depot\.png/);assert.match(discoveryOverlay(s,crew,graph,coords).inspections,/2 Crew · Depot · Player 1/);
});
test("mission lane starts connected and unoutlined, partial line no terminator, only completion has outlined circle, no leader or visible number/VP labels",()=>{
  const partial=missionLane(2,7,colors[0]);assert.match(partial,/mission-lane-progress/);assert.equal((partial.match(/mission-lane-tick/g)??[]).length,7);assert.doesNotMatch(partial,/mission-lane-complete|<text/);assert.match(partial,/<circle class="mission-lane-start"[^>]*fill="#3385ed"\/>/);
  const zero=missionLane(0,7,colors[0]);assert.doesNotMatch(zero,/mission-lane-progress/);
  const full=missionLane(7,7,colors[0]);assert.match(full,/mission-lane-complete[^>]*stroke="#f5e5d7"/);
  const body=missionProgressGuide(fixture(),crew);assert.equal((body.match(/discovery-mission-lane/g)??[]).length,6);assert.match(body,/Liberation/);assert.match(body,/Recovery/);assert.doesNotMatch(body,/Innovation|Leader| VP|Player 1|<text/);
});

test("Discovery reveal notices name non-producing terrain explicitly",async()=>{
 const {discoveryName}=await import("../src/discovery-art.js");
 assert.equal(discoveryName("open"),"Open terrain");
 assert.equal(discoveryName("B"),"Barren ground");
 assert.equal(discoveryName("barren"),"Barren ground");
 assert.equal(discoveryName("research-station"),"Research Station");
});
