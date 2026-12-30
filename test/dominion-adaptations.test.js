import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedV4,step,project,legal,replay} from "../src/rules/engine.js";
import {installSpatial,geometry,mapForV4,movable} from "../src/rules/frontier.js";
import {spatial} from "../src/spatial.js";
import {researchThefts,researchResult,researchPaths} from "../src/rules/research.js";
import {deal} from "../src/rules/card-stock.js";
import {ledgerFor} from "../src/profiles.js";
import {move} from "../src/rules/actions.js";
import {count} from "../src/rules/world.js";
import {seeded} from "./scenario.js";
installSpatial(spatial);
const make=(scenarioId,seats=3)=>createIsolatedV4({gameType:"dominion",scenarioId,seats,mode:"fixed",mapRevision:2025,rulesetVersion:1},seeded(53));
const send=(s,action,actor=s.active,source=seeded(17))=>step(s,{id:"c"+s.revision,version:4,revision:s.revision,actor,action},source);
const fund=(s,id,amount)=>move(s.bank,s.players[id].hand,amount,s.config.seats,ledgerFor(s.config));
function approach(s,kind){
 const g=geometry(s);
 for(const [edge,reward] of Object.entries(s.expedition.rewards)){
  if(reward.kind!==kind)continue;
  for(const v of g.edges[edge].ends){
   const path=g.incident[v].find(k=>k!==edge&&g.edges[k].tiles.some(t=>g.regions["."].includes(t)));
   if(path){s.rovers[path]=0;return edge}
  }
 }
 throw Error("Missing expedition approach");
}
function stockCount(s,id){const p=s.progressStock.players[id];return p.privateIds.length+p.awards.length}
test("Lost Expedition private deck choice replaces normal card: no duplicate claim or hidden disclosure",()=>{
 let s=make("lost-expedition");assert.equal(s.deck.length,0);assert.ok(!s.rewardCards);
 assert.deepEqual(replay(s,mapForV4),s);s.phase="action";fund(s,0,{P:2,O:2});
 const edge=approach(s,"card"),before=stockCount(s,0);
 s=send(s,{type:"rover",edge});assert.equal(s.phase,"effect");
 assert.equal(s.expedition.rewards[edge],undefined);
 assert.deepEqual(project(s,0).effect.targets,["research","commerce","security"]);
 assert.equal(project(s,1).effect.targets,undefined);
 assert.ok(!project(s,1).effects&&!project(s,0).progressStock);
 assert.throws(()=>send(s,{type:"end"}));
 const a=legal(s,0).find(x=>x.target==="security");
 assert.throws(()=>send(s,a,1));assert.throws(()=>send(s,{...a,target:"not-a-track"}));
 const beforePile=s.progressStock.piles.security.length;
 s=send(s,a);assert.equal(s.phase,"action");
 assert.equal(s.progressStock.piles.security.length,beforePile-1);
 assert.equal(stockCount(s,0),before+1);assert.equal(s.players[0].cards.length,0);
 assert.equal(s.effects.queue.length,0);assert.throws(()=>send(s,a));
});
test("progress free Rover claim resumes its pending second-route choice",()=>{
 let s=make("lost-expedition");s.phase="action";
 const edge=approach(s,"card"),pile=s.progressStock.piles.research,n=pile.findIndex(k=>k.startsWith("route-engineering:"));
 pile.unshift(...pile.splice(n,1));const cardId=pile[0];deal(s.progressStock,0,"research");
 s=send(s,{type:"playProgress",cardId});
 s=send(s,legal(s,0).find(a=>a.target==="rover|"+edge));
 assert.equal(s.phase,"effect");assert.equal(s.effects.resume,"progress");
 s=send(s,legal(s,0).find(a=>a.target==="commerce"));
 assert.equal(s.phase,"progress");assert.equal(s.progressFlow.remaining,1);
 s=send(s,legal(s,0).find(a=>a.target==="done"));assert.equal(s.phase,"action");
 assert.equal(s.expedition.rewards[edge],undefined);
});
test("Lost Expedition recovery point and station claims remain intact",()=>{
 let s=make("lost-expedition",6);s.phase="action";fund(s,0,{P:3,O:3,M:2,F:2});
 const point=approach(s,"point");s=send(s,{type:"rover",edge:point});
 assert.equal(s.expedition.points[0],1);
 const edge=approach(s,"station"),g=geometry(s),resource=s.expedition.rewards[edge].resource;
 s=send(s,{type:"rover",edge});assert.deepEqual(s.expedition.pending[0],[resource]);
 const v=g.initial.find(v=>g.incident[v].some(e=>g.edges[e].tiles.some(t=>g.regions["."].includes(t))));
 s.roads[g.incident[v].find(e=>g.edges[e].tiles.some(t=>!g.regions["."].includes(t)))]=0;
 s=send(s,{type:"habitat",vertex:v});assert.equal(s.phase,"recover");
 const cmd=legal(s,0)[0];assert.ok(g.edges[cmd.edge].ends.includes(v));
 s=send(s,cmd);assert.equal(s.stations.length,1);assert.equal(s.phase,"action");
});
test("Science Exchange has distinct data and commodity ledgers, first-raid plus link gate",()=>{
 let s=make("science-exchange");s.phase="pirate";s.resume="action";
 const g=geometry(s),t=g.tiles.find(t=>t.kind==="open");
 assert.equal(s.goal,16);assert.equal(s.research.sites.length,8);
 s.rovers[t.sides[0]]=1;s.rovers[t.sides[1]]=2;
 s.research.data[1]=2;s.research.sites[1].supply-=2;
 fund(s,2,{electronics:1});s.players[2].losses=1;
 s.research.sites[0].linked.push(0);
 assert.deepEqual(legal(s,0),[]);
 s.raid.arrivals=1;s.travel="frame";s.research.sites[0].linked=[];
 assert.ok(!legal(s,0).some(a=>a.piece==="travel"));
 s.research.sites[0].linked.push(0);
 assert.ok(legal(s,0).every(a=>a.takeData&&a.victim===1));
 const handBefore=structuredClone(s.players.map(p=>p.hand));
 s=send(s,legal(s,0)[0]);assert.deepEqual(s.players.map(p=>p.hand),handBefore);
 assert.deepEqual(s.research.data,[1,1,0]);assert.equal(s.players[1].losses,1);
 assert.equal(project(s,0).players[0].resources,0);assert.equal(project(s,0).players[2].commodities,1);
 assert.equal(s.route,null);
 const research=s.research;research.data=[4,5,0];
 assert.deepEqual(researchResult(research,[12,0,0],0,false,16).winners,[]);
 assert.deepEqual(researchResult(research,[14,0,0],0,false,16).winners,[0]);
});
test("Science station linked route locks, emits data exactly once per production and no route award",()=>{
 let s=make("science-exchange"),g=geometry(s),site=s.research.sites[0],queue=[[site.at,[]]],seen=new Set([site.at]),home,path;
 for(const [v,route] of queue){
  if(g.initial.includes(v)){home=v;path=route;break;}
  for(const e of g.incident[v].filter(e=>g.edges[e].tiles.some(t=>g.regions["."].includes(t)))){
   const w=g.edges[e].ends.find(w=>w!==v);if(!seen.has(w)){seen.add(w);queue.push([w,[...route,e]])}
  }
 }
 assert.ok(path?.length);s.buildings[home]={owner:0,kind:"habitat"};s.phase="action";
 for(const edge of path.slice(1))s.rovers[edge]=0;
 fund(s,0,{P:1,O:1});s=send(s,{type:"rover",edge:path[0]});
 assert.equal(s.research.data[0],1);
 assert.ok(path.every(e=>researchPaths(g,s.buildings,s.rovers,s.research,0).locked.has(e)));
 assert.ok(!movable(s,0).some(a=>path.includes(a.from)));
 s.phase="roll";const a=Math.max(1,site.number-6),b=site.number-a;
 const tape=[a-1,b-1,3];s=send(s,{type:"roll"},0,()=>tape.shift());
 assert.equal(s.research.data[0],2);
 assert.equal(s.route,null);
 const total=s.research.reserve+s.research.data.reduce((n,x)=>n+x,0)+s.research.sites.reduce((n,x)=>n+x.supply,0);
 assert.equal(total,50);
});
