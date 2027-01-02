import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV6,legal,step,project} from "../src/rules/engine.js";
import {graph6,map6,adjacentEdges,openEdge,unknownAt} from "../src/rules/discovery/geometry.js";
import {placeRover,beginMovement,cargoToken} from "../src/rules/discovery/movement.js";
import {discoveryPieceLayout,layoutDiscoveryCargo} from "../src/discovery-render.js";
import {DISCOVERY_STYLE as S} from "../src/discovery-art.js";
import {seeded} from "./scenario.js";
const cfg={gameType:"discovery",scenarioId:"research-partnerships",seats:3,mode:"variable",rulesetVersion:1,mapRevision:2027};
const state=(seats=3)=>createIsolatedV6({...cfg,seats},seeded(18));
const coordinates=g=>{const x=(g.bounds.x[0]+g.bounds.x[1])/2,y=(g.bounds.y[0]+g.bounds.y[1])/2;return p=>[(p.x-x)*45*Math.sqrt(3),(p.y-y)*45];};
const envelope=(g,coords)=>({left:coords({x:g.bounds.x[0],y:0})[0]-42,right:coords({x:g.bounds.x[1],y:0})[0]+42});
const contained=(x,r,b)=>x-r>=b.left-1e-8&&x+r<=b.right+1e-8;
function makeKnown(s,id){
  const tile=s.tiles.find(t=>t.id===id);if(tile.resource!=="unknown")return;
  const pool=s.discovery.privateFog[map6(s).public.regions[id]],i=pool.faces.findIndex(f=>["P","M","O","W","F"].includes(f.resource));
  assert.ok(i>=0,"fixture uses real stock");tile.resource=pool.faces.splice(i,1)[0].resource;tile.number=pool.numbers.pop();
}
function send(s,type,match=()=>true){
  const a=legal(s,0).find(a=>a.type===type&&match(a));assert.ok(a,"expected legal "+type);
  return step(s,{version:6,actor:0,id:"guide-"+s.revision,revision:s.revision,action:a},seeded(100+s.revision));
}
function prototype(s){s.discovery.prototypeSupply--;return cargoToken(s.discovery,"prototype");}
test("a legal outer Depot and transferred Crew/Prototype stay inside the fixed guide gutter",()=>{
  // Controlled starting fixture: actual stock tile was already revealed,
  // colonist loaded and owner at movement. Subsequent actions are real legal
  // Found, upgrade, build and transfer commands, not a fake public projection.
  let s=state();const g=graph6(s),v="v17,5",e="ev17,5/v17,7",coords=coordinates(g),bounds=envelope(g,coords);
  makeKnown(s,g.vertices[v].tiles[0]);s.phase="action";s.active=0;s.turn=5;
  let r=placeRover(s,0,e,[cargoToken(s.discovery,"colonist")]);
  beginMovement(s,0);s=send(s,"discoverySelectRover",a=>a.rover===r);s=send(s,"discoveryFound",a=>a.vertex===v);
  // Next action turn, with resources transferred from the bank.
  s.phase="action";s.discovery.movement=null;s.turn+=3;
  for(const k of ["F","W","O","P"]){s.players[0].hand[k]+=4;s.bank[k]-=4;}
  s=send(s,"depot",a=>a.vertex===v);s=send(s,"buildCrew",a=>a.vertex===v);s=send(s,"buildDiscoveryRover",a=>a.vertex===v&&a.edge===e);
  r=Object.keys(s.discovery.rovers)[0];s.discovery.rovers[r].cargo.push(prototype(s));beginMovement(s,0);
  s=send(s,"discoverySelectRover",a=>a.rover===r);s=send(s,"discoveryTransfer",a=>a.vertex===v&&a.from==="rover");
  const p=project(s,0),before=discoveryPieceLayout(p,g,coords).depots[0],after=discoveryPieceLayout(p,g,coords,bounds).depots[0];
  assert.deepEqual(after.cargo.map(c=>c.kind),["crew","prototype"]);
  assert.ok(before.cargoLayout.some(c=>!contained(c.at[0],c.radius+S.cargoStroke/2,bounds)),"RC1 placement really overlaps the guide");
  assert.ok(after.cargoLayout.every(c=>contained(c.at[0],c.radius+S.cargoStroke/2,bounds)));
  assert.deepEqual(after.at,before.at);assert.deepEqual(after.cargo,before.cargo);
});
for(const side of ["left","right"])test("outer "+side+" crowded Rover edge, actual transit and two-cargo holds remain clear of guides",()=>{
  let s=state(5);const g=graph6(s),coords=coordinates(g),bounds=envelope(g,coords);
  const x=g.bounds.x[side==="left"?0:1],edge=Object.entries(g.edges).find(([,e])=>{
    if(!e.ends.every(v=>g.vertices[v].x===x)||e.tiles.length!==1)return false;
    const [a,b]=e.ends.map(v=>coords(g.vertices[v])),dy=b[1]-a[1];
    return !contained(a[0]-Math.sign(dy)*32,S.roverRadius+5,bounds);
  })?.[0];
  assert.ok(edge);for(const t of unknownAt(s,g,edge))makeKnown(s,t);
  const source=adjacentEdges(g,edge).find(e=>openEdge(s,g,e));assert.ok(source);
  s.phase="action";s.active=0;s.turn=5;
  const hold=()=>[cargoToken(s.discovery,"crew"),prototype(s)];
  placeRover(s,1,edge,hold());placeRover(s,2,edge,hold());
  const r=placeRover(s,0,source,hold());beginMovement(s,0);s=send(s,"discoverySelectRover",a=>a.rover===r);s=send(s,"discoveryMove",a=>a.rover===r&&a.to===edge);
  const p=project(s,0),before=discoveryPieceLayout(p,g,coords).rovers,after=discoveryPieceLayout(p,g,coords,bounds).rovers;
  assert.ok(after.find(r0=>r0.id===r).inTransit,"actual legal crowded-edge crossing");
  assert.ok(!contained(before.find(r0=>r0.id===r).at[0],S.roverRadius+5,bounds),"RC1 transit ring really overlaps a fixed guide here");
  for(const r0 of after){
    assert.ok(contained(r0.at[0],r0.radius+(r0.inTransit?5:S.roverStroke/2),bounds),"Rover outline stays clear");
    assert.ok(r0.cargoLayout.every(c=>contained(c.at[0],c.radius+S.cargoStroke/2,bounds)),"Cargo stays clear");
    assert.deepEqual(r0.cargo,before.find(x=>x.id===r0.id).cargo);
  }
});
test("interior layout unchanged; candidate score and deterministic corner preference retained",()=>{
  const cargo=[{id:"a",kind:"crew"},{id:"b",kind:"prototype"}];
  const before=layoutDiscoveryCargo([20,30],S.depotRadius,cargo,[]);
  assert.deepEqual(layoutDiscoveryCargo([20,30],S.depotRadius,cargo,[],{left:-800,right:800}),before);
});
