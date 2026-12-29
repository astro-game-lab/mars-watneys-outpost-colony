import test from "node:test";
import assert from "node:assert/strict";
import {create,project} from "../src/rules/engine.js";
import {boardFor} from "../src/rules/world.js";
import {marauderRoute,renderMap} from "../src/map.js";
import {seeded} from "./scenario.js";

const position=([x,y])=>[x*45*Math.sqrt(3),y*45];
const point=v=>position([v.x,v.y]);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const approved=[[-7,-9],[-5,-9],[-6,-6],[-7,-3],[-8,0],[-7,3],[-6,6],[-4,6]];
for(const seats of [3,4,5,6])for(const mode of ["fixed","variable"])
test("Marauder route clears the terrain, station tips and pads: "+seats+" "+mode,()=>{
  const {graph}=boardFor(seats);
  for(let seed=1;seed<=32;seed++){
    const s=create({gameType:"ascendancy",rulesetVersion:1,seats,mode},seeded(seed));
    const route=marauderRoute(graph,s.stations);
    if(seats<=4&&mode==="fixed")assert.deepEqual(route,approved);
    assert.equal(route.length,8);assert.equal(new Set(route.map(String)).size,8);
    assert.ok(route[1][0]>route[0][0]);assert.equal(route[1][1],route[0][1]);
    for(let i=1;i<8;i++)assert.ok(Math.abs(dist(position(route[i]),position(route[i-1]))-90*Math.sqrt(3))<.01);
    for(let i=0;i<8;i++){
      const q=position(route[i]);
      const d=Math.min(...graph.tiles.map(t=>dist(q,point(t))));
      assert.ok(i<7?d>200:Math.abs(d-90*Math.sqrt(3))<.01);
      assert.ok(Math.abs(route[i][1])<=(seats>4?12:9));
      for(const {edge} of s.stations){
        const [a,b]=graph.edges.get(edge).ends.map(id=>point(graph.vertices.get(id)));
        const x=(a[0]+b[0])/2,y=(a[1]+b[1])/2,dx=b[0]-a[0],dy=b[1]-a[1],sign=Math.sign(x*dy-y*dx);
        const tip=[x+sign*dy*Math.sqrt(3)/2,y-sign*dx*Math.sqrt(3)/2];
        const pad=Math.abs(x)>Math.abs(y)?[tip[0]+Math.sign(x)*72,tip[1]-9]:[tip[0],tip[1]+Math.sign(y)*66-9];
        assert.ok(dist(q,tip)>=58&&dist(q,pad)>=58);
      }
    }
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
