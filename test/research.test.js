import {test} from "node:test";
import assert from "node:assert/strict";
import {resolveProfile,options} from "../src/profiles.js";
import {spatial} from "../src/spatial.js";
import {researchSetup,researchTerrain,researchPaths,establish,researchProduction,researchThefts,stealData,researchResult} from "../src/rules/research.js";
function setup(seats=4,mode="fixed"){
  const p=resolveProfile({gameType:"frontier",scenarioId:"science-exchange",mode,seats});
  const {graph:g}=spatial(p,37);
  const r=researchSetup(p,g,seats-1);
  return {r,g};
}
test("three rounds, last-round yield and no research island settlement or land threat",()=>{
  for(const seats of [3,4,5,6])for(const mode of options("frontier",seats,"science-exchange")){
    const {r,g}=setup(seats,mode);
    assert.equal(r.sites.length,seats>4?12:8);
    assert.equal(r.reserve,10);
    assert.ok(r.sites.every(t=>t.supply===5));
    const clockwise=[seats-1,...Array.from({length:seats-1},(_,j)=>j)];
    assert.deepEqual(r.placements.map(t=>t.owner),[...clockwise,...clockwise.toReversed(),...clockwise]);
    assert.ok(r.placements.every((p,i)=>p.yield===(i>=2*seats)));
    const {habitats,landTargets}=researchTerrain(g);
    for(const site of r.sites)for(const id of g.vertices[site.at].tiles){
      const t=g.tiles.find(t=>t.id===id);
      if(t.kind==="open")continue;
      assert.ok(!landTargets.includes(id));
      assert.ok(t.corners.every(v=>!habitats.includes(v)));
    }
  }
});
test("a link closes its path, retains extensions and grants data once",()=>{
  for(const seats of [3,6]){
    const {r,g}=setup(seats);
    const start=r.sites[0].at;
    const queue=[[start,[]]],seen=new Set([start]);
    const open=e=>g.edges[e].tiles.some(t=>g.regions["."].includes(t));
    let path,home;
    for(const [v,route] of queue){
      if(g.initial.includes(v)){path=route;home=v;break;}
      for(const e of g.incident[v].filter(open)){
        const w=g.edges[e].ends.find(u=>u!==v);
        if(!seen.has(w)){seen.add(w);queue.push([w,[...route,e]]);}
      }
    }
    assert.ok(path.length);
    const branch=g.incident[start].find(e=>!path.includes(e)&&open(e));
    assert.ok(branch);
    const links=Object.fromEntries([...path,branch].map(e=>[e,0]));
    const {connected,locked}=researchPaths(g,{[home]:{owner:0}},links,r,0);
    assert.ok(connected.has(start));
    assert.ok(path.every(e=>locked.has(e)));
    assert.ok(!locked.has(branch));
    const next=establish(r,0,connected);
    assert.equal(next.sites[0].supply,4);
    assert.equal(next.data[0],1);
    assert.deepEqual(establish(next,0,connected),next);
  }
});
test("production uses a reserve only for nonempty sites and skips underfunded groups on general exhaustion",()=>{
  const {r}=setup();
  Object.assign(r.sites[0],{supply:1,linked:[0,1,2]});
  const {next}=researchProduction(r,r.sites[0].number);
  assert.deepEqual(next.data,[1,1,1,0]);assert.equal(next.reserve,8);
  assert.deepEqual(researchProduction(next,next.sites[0].number).next,next);
  r.reserve=0;
  assert.deepEqual(researchProduction(r,r.sites[0].number).next,r);
  assert.equal(r.sites[0].supply,1);
});
test("travel prerequisite, data-only target, Fair eligibility, one tally, resource privacy",()=>{
  const {r,g}=setup();
  const t=g.tiles.find(t=>t.kind==="open");
  const s={players:r.data.map(()=>({hand:{},losses:0})),buildings:{},rovers:{[t.sides[0]]:1,[t.sides[1]]:2},active:0,travel:"frame",pirate:null,config:{fair:true}};
  r.data[1]=2;s.players[2].hand.P=1;s.players[2].losses=1;
  assert.ok(!researchThefts(s,g,r).some(a=>a.piece==="travel"));
  r.sites[0].linked.push(0);
  const legal=researchThefts(s,g,r);
  assert.ok(legal.length&&legal.every(a=>a.takeData&&a.victim===1));
  const before=structuredClone(s.players.map(p=>p.hand));
  stealData(s,g,r,legal[0]);
  assert.deepEqual(r.data,[1,1,0,0]);assert.equal(s.players[1].losses,1);
  assert.deepEqual(s.players.map(p=>p.hand),before);
  assert.throws(()=>stealData(s,g,r,legal[0]));
});
test("14 active immediately, five empty at turn end only, score then data then joint winners",()=>{
  const {r}=setup(6);
  r.data=[4,5,0,0,0,0];
  assert.deepEqual(researchResult(r,[12,0,0,0,0,0],0,false).winners,[0]);
  r.sites.slice(0,5).forEach(t=>t.supply=0);
  const scores=[7,7,8,1,2,3];
  assert.deepEqual(researchResult(r,scores,2,false).winners,[]);
  assert.deepEqual(researchResult(r,scores,2,true).winners,[1]);
  r.data[0]=5;
  assert.deepEqual(researchResult(r,scores,2,true).winners,[0,1]);
});
