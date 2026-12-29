import test from "node:test";
import assert from "node:assert/strict";
import {create,project} from "../src/rules/engine.js";
import {boardFor} from "../src/rules/world.js";
import {marauderRoute,renderMap} from "../src/map.js";
import {seeded} from "./scenario.js";

const position=([x,y])=>[x*45*Math.sqrt(3),y*45];
const point=v=>position([v.x,v.y]);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const approved=[[-6,-4],[-6,-2],[-7,-1],[-7,1],[-6,2],[-6,4],[-5,5],[-4,6]];
const distanceToLink=(q,a,b)=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy)));
  return dist(q,[a[0]+t*dx,a[1]+t*dy]);
};
for(const seats of [3,4,5,6])for(const mode of ["fixed","variable"])
test("Marauder edge route clears terrain and station art: "+seats+" "+mode,()=>{
  const {graph}=boardFor(seats);
  for(let seed=1;seed<=64;seed++){
    const s=create({gameType:"ascendancy",rulesetVersion:1,seats,mode},seeded(seed));
    const layout=marauderRoute(graph,s.stations),route=layout.stops;
    if(seats<=4&&mode==="fixed")assert.deepEqual(route,approved);
    assert.equal(route.length,8);assert.equal(new Set(route.map(String)).size,8);
    for(let i=1;i<8;i++)assert.ok(Math.abs(dist(position(route[i]),position(route[i-1]))-90)<.01);
    // The arrival is an equilateral triangle on an unused coastal edge;
    // all other stops are outside the playable graph.
    const end=position(route[7]),arrival=graph.edges.get(layout.edge);
    assert.equal(arrival.tiles.length,1);
    assert.ok(!s.stations.some(t=>t.edge===layout.edge));
    for(const id of arrival.ends)assert.ok(Math.abs(dist(end,point(graph.vertices.get(id)))-90)<.01);
    const vertices=[...graph.vertices.values()];
    for(const p of route){
      const q=position(p);
      assert.ok(vertices.every(v=>dist(q,point(v))>=48-.01));
      assert.ok(p[0]<0&&Math.abs(p[1])<=Math.max(...graph.tiles.map(t=>Math.abs(t.y)))+2);
    }
    for(const {edge} of s.stations){
      const [a,b]=graph.edges.get(edge).ends.map(id=>point(graph.vertices.get(id)));
      const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,dx=b[0]-a[0],dy=b[1]-a[1],sign=Math.sign(x*dy-y*dx);
      const tip=[x+sign*dy*Math.sqrt(3)/2,y-sign*dx*Math.sqrt(3)/2];
      const original=Math.abs(x)>Math.abs(y)?[tip[0]+Math.sign(x)*72,tip[1]-9]:[tip[0],tip[1]+Math.sign(y)*66-9];
      const pad=layout.pads[edge]??original;
      assert.ok(dist(original,pad)<=48+.01);
      for(const p of route){assert.ok(dist(position(p),tip)>=46-.01);assert.ok(dist(position(p),pad)>=50-.01);}
      for(let i=1;i<8;i++){
        assert.ok(distanceToLink(tip,position(route[i-1]),position(route[i]))>=23-.01);
        assert.ok(distanceToLink(pad,position(route[i-1]),position(route[i]))>=30-.01);
      }
    }
    assert.deepEqual(marauderRoute(graph,[...s.stations].reverse()),layout);
  }
});

test("Marauder arrival is a standard stop and the temporary attack marker preserves state",()=>{
  const s=create({gameType:"ascendancy",rulesetVersion:1,seats:3,mode:"fixed"},seeded(1));
  const view=project(s,0),crew=[{color:"#ffffff"},{color:"#3385ed"},{color:"#ee3947"}];
  const unchanged=JSON.stringify(view),map={};
  const {stops}=marauderRoute(boardFor(3).graph,view.stations);
  const marker=p=>'translate('+position(p).join(" ")+')"><g class="marauder"';
  renderMap(map,view,crew,"","",0);
  assert.equal((map.innerHTML.match(/class="raid-arrival"/g)||[]).length,1);
  assert.equal((map.innerHTML.match(/class="raid-stop" r="5"/g)||[]).length,8);
  assert.equal((map.innerHTML.match(/class="marauder"/g)||[]).length,1);
  assert.ok(map.innerHTML.includes(marker(stops[0])));
  renderMap(map,view,crew,"","",0,"",true);
  assert.ok(map.innerHTML.includes(marker(stops[7])));
  assert.equal(JSON.stringify(view),unchanged);
  for(let i=0;i<7;i++){
    view.raid.position=i;renderMap(map,view,crew,"","",0);
    assert.ok(map.innerHTML.includes(marker(stops[i])));
  }
});


test("Trade Envoy is painted over terrain artwork and offset from the number",()=>{
  const s=create({gameType:"ascendancy",rulesetVersion:1,seats:3,mode:"fixed"},seeded(1));
  const view=project(s,0),tile=view.tiles.find(t=>t.number);
  view.envoy={owner:0,tile:tile.id,resource:tile.resource};
  const map={};renderMap(map,view,[{color:"#ffffff"},{color:"#3385ed"},{color:"#ee3947"}],"","",0);
  const number=map.innerHTML.indexOf('data-tile="'+tile.id+'"');
  const envoy=map.innerHTML.indexOf('class="trade-envoy"');
  assert.ok(number>=0&&envoy>number);
  const [x,y]=position([boardFor(3).graph.tiles.find(t=>t.id===tile.id).x,boardFor(3).graph.tiles.find(t=>t.id===tile.id).y]);
  assert.ok(map.innerHTML.includes('translate('+(x+41)+' '+(y-29)+')"><g class="trade-envoy"'));
  assert.ok(Math.hypot(41,29)>24+16);
});

test("map Guardian artwork is smaller while keeping the full touch target",()=>{
  const s=create({gameType:"ascendancy",rulesetVersion:1,seats:3,mode:"fixed"},seeded(1));
  const view=project(s,0), vertices=[...boardFor(3).graph.vertices.keys()];
  view.units=Object.fromEntries([1,2,3].map((rank,i)=>[vertices[i],{owner:0,rank,ready:rank%2===1}]));
  const map={};renderMap(map,view,[{color:"#ffffff"},{color:"#3385ed"},{color:"#ee3947"}],"","",0);
  assert.equal((map.innerHTML.match(/class="guardian-chit" transform="scale\(\.82\)"/g)||[]).length,3);
  assert.ok(25*.82<23);
  assert.equal((map.innerHTML.match(/x="-17" y="-20" width="34" height="34"/g)||[]).length,3);
  for(const v of vertices.slice(0,3))assert.ok(map.innerHTML.includes('circle r="22" tabindex="0" role="button" data-id="'+v+'"'));
});
