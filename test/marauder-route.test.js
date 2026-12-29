import test from "node:test";
import assert from "node:assert/strict";
import {create} from "../src/rules/engine.js";
import {boardFor} from "../src/rules/world.js";
import {marauderRoute} from "../src/map.js";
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
