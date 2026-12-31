import test from "node:test";
import assert from "node:assert/strict";
import {create,step,project,legal,replay} from "../src/rules/engine.js";
import {geometry,installSpatial,movable} from "../src/rules/frontier.js";
import {establish,researchProduction} from "../src/rules/research.js";
import {score,count} from "../src/rules/world.js";
import {spatial} from "../src/spatial.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const init=(seats=4)=>create({seats,mode:"fixed",gameType:"frontier",scenarioId:"science-exchange",mapRevision:2025},seeded(32));
const run=(s,action,draw=seeded(15))=>step(s,{version:2,actor:s.active,action,revision:s.revision,id:"r"+s.revision},draw);
const total=r=>r.data.reduce((a,b)=>a+b,0)+r.reserve+r.sites.reduce((n,v)=>n+v.supply,0);
test("three true rounds, no resources until final placement, deterministic command replay",()=>{
 for(const n of [3,4,5,6]){
  let s=init(n),draw=seeded(81);
  while(s.phase==="start")s=run(s,{type:"start"},draw);
  const first=s.active,order=Array.from({length:n},(_,i)=>(i+first)%n);
  assert.deepEqual(s.queue,[...order,...order.toReversed(),...order]);
  for(let i=0;i<n*3;i++){
    const id=s.active;
    const build=legal(s,id)[0];
    assert.equal(build.type,"habitat");
    s=run(s,build);
    if(i<2*n)assert.equal(count(s.players[id].hand),0);
    else assert.ok(count(s.players[id].hand)>0);
    s=run(s,legal(s,id)[0]);
  }
  assert.equal(s.phase,"roll");assert.equal(s.active,first);
  assert.deepEqual(replay(JSON.parse(JSON.stringify(s))),s);
 }
});
test("short reserve preserves independent fully-funded production, no order preference, no deadlock",()=>{
 const s=init(6),r=s.research;
 const groups=r.sites.slice(0,3);
 for(const [j,t] of groups.entries())Object.assign(t,{number:6,linked:[j,j+1],supply:j===2?3:1});
 r.reserve=1;
 const before=total(r);
 const {next}=researchProduction(r,6);
 assert.equal(next.reserve,1);assert.equal(total(next),before);
 assert.deepEqual(next.data,[0,0,1,1,0,0]);
 assert.deepEqual(next.sites.slice(0,3).map(t=>t.supply),[1,1,1]);
 assert.deepEqual(researchProduction({...r,sites:r.sites.toReversed()},6).next.data,next.data);
 s.phase="roll";const out=run(s,{type:"roll"},()=>2);
 assert.deepEqual(out.research,next);assert.equal(out.phase,"action");
 r.reserve=2;
 assert.deepEqual(researchProduction(r,6).next.data,[1,2,2,1,0,0]);
 r.sites[0].supply=0;
 const acquired=establish(r,4,new Set([r.sites[0].at]));
 assert.equal(acquired.data[4],0);assert.equal(acquired.reserve,2);
 assert.ok(acquired.sites[0].linked.includes(4));
});
test("depletion ends either paired opportunity, joint winners survive JSON projection and terminal lock",()=>{
 for(const active of [0,3]){
  const s=init(6);s.phase="action";s.primary=0;s.active=active;s.role=active?"secondary":"primary";
  for(const t of s.research.sites.slice(0,5))t.supply=0;
  s.research.data=[6,6,4,4,3,2];
  score(s,geometry(s));assert.equal(s.phase,"action");
  const out=run(s,{type:"end"});
  assert.equal(out.phase,"finished");assert.equal(out.active,active);
  assert.equal(out.winner,null);assert.deepEqual(out.winners,[0,1]);
  assert.deepEqual(project(out,null).winners,[0,1]);
  assert.deepEqual(project(out,null).players.map(p=>p.points),out.players.map(p=>p.points));
  assert.throws(()=>run(out,{type:"end"}));assert.deepEqual(legal(out,active),[]);
  s.research.data=[6,7,4,4,3,1];
  assert.equal(run(s,{type:"end"}).winner,1);
 }
});
test("data versus card, shared Fair minimum, no random draw for data, public score updates both ways",()=>{
 const s=init(),g=geometry(s),t=g.tiles.find(t=>t.kind==="open");
 s.phase="pirate";s.resume="action";s.travel="frame";s.research.sites[0].linked=[0];
 s.research.data=[1,2,0,0];s.rovers[t.sides[0]]=1;
 s.players[1].hand.M=1;s.bank.M--;
 const land=g.tiles.find(t=>t.kind==="land"&&t.id!==s.pirate);
 s.buildings[land.corners[0]]={owner:2,kind:"habitat"};s.players[2].hand.P=1;s.bank.P--;
 s.players[2].losses=1;
 const choices=legal(s,0).filter(a=>a.tile===t.id);
 assert.equal(choices.length,2);assert.ok(legal(s,0).every(a=>a.victim===1));
 const data=run(s,choices.find(a=>a.takeData),()=>{throw Error("no draw")});
 assert.deepEqual(data.research.data,[2,1,0,0]);
 assert.equal(data.players[0].points,1);assert.equal(data.players[1].points,0);
 assert.equal(data.players[1].losses,1);assert.equal(data.players[1].hand.M,1);
 assert.equal(project(data,0).players[1].hand,undefined);
 const card=run(s,choices.find(a=>!a.takeData));
 assert.equal(card.players[0].hand.M,1);assert.equal(card.players[1].losses,1);
 assert.deepEqual(card.research.data,s.research.data);
 s.players[1].hand.M=0;
 assert.ok(legal(s,0).every(a=>a.takeData));
 s.players[1].losses=2;
 assert.ok(legal(s,0).every(a=>a.victim===2&&!a.takeData));
});
test("Rover command establishes a permanent public link, pays once, and locks the connected route",()=>{
 const s=init(),g=geometry(s),target=s.research.sites[0];
 s.phase="action";s.players[0].hand.P=1;s.players[0].hand.O=1;s.bank.P--;s.bank.O--;
 const queue=[[target.at,[]]],seen=new Set([target.at]);
 let path;
 for(const [v,edges] of queue){
   if(g.initial.includes(v)){path=edges;s.buildings[v]={owner:0,kind:"habitat"};break;}
   for(const e of g.incident[v]){
     if(!g.edges[e].tiles.some(k=>g.regions["."].includes(k)))continue;
     const w=g.edges[e].ends.find(k=>k!==v);
     if(!seen.has(w)){seen.add(w);queue.push([w,[...edges,e]]);}
   }
 }
 for(const edge of path.slice(1))s.rovers[edge]=0;
 const out=run(s,{type:"rover",edge:path[0]});
 assert.equal(out.research.data[0],1);assert.equal(out.research.sites[0].supply,4);
 assert.deepEqual(project(out,2).research.sites[0].linked,[0]);
 out.fresh=[];
 assert.ok(!movable(out,0).some(a=>path.includes(a.from)));
 for(const e of Object.keys(g.edges).slice(0,25))out.roads[e]=0;
 score(out,g);assert.equal(out.route,null);
});
test("production can end the primary turn immediately or wait for the scoring secondary",()=>{
 for(const seat of [0,3]){
   const s=init(6);
   s.phase="roll";s.active=s.primary=0;s.role="primary";
   const r=s.research;
   // Redistribute existing supply without changing its total.
   r.data[seat]=27;r.reserve=0;
   for(const [i,t] of r.sites.slice(1,5).entries())t.supply=i===3?3:0;
   Object.assign(r.sites[0],{number:6,linked:[seat]});
   const out=run(s,{type:"roll"},()=>2);
   assert.equal(total(out.research),70);
   assert.equal(out.players[seat].points,14);
   assert.equal(out.phase,seat?"action":"finished");
   const end=seat?run(out,{type:"end"}):out;
   assert.equal(end.winner,seat);
   assert.deepEqual(end.winners,[seat]);
   assert.equal(end.active,seat);
 }
});
test("reject forged Research transfers and keep card identities private for viewers",()=>{
 const s=init(),t=geometry(s).tiles.find(t=>t.kind==="open");
 s.phase="pirate";s.resume="action";s.travel="frame";s.rovers[t.sides[0]]=1;
 s.players[1].hand.M=1;s.bank.M--;
 const action={type:"pirate",piece:"travel",tile:t.id,victim:1,takeData:true};
 assert.throws(()=>run(s,action),/Illegal/);
 s.research.sites[0].linked.push(0);
 assert.throws(()=>run(s,action),/Illegal/);
 s.research.data[1]=1;
 assert.throws(()=>run(s,{...action,victim:2}),/Illegal/);
 const out=run(s,action);
 for(const seat of [null,0,2,3]){
   const view=project(out,seat);
   assert.equal(view.players[1].hand,undefined);
   assert.equal(view.players[1].cards,undefined);
   assert.equal(view.deck,undefined);
   assert.equal(view.log,undefined);
   assert.deepEqual(view.research.data,[1,0,0,0]);
 }
});
