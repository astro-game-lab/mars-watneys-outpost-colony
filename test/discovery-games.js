// Qualification matrix for all seven scenarios, four seat counts and levels.
// Run once per BOT_LEVEL=Easy|Medium|Hard; optional scenario:seat prefix.
// No fixture mutation: every decision is projected, validated, applied and replayed.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {relative} from "node:path";
import {createIsolatedV6,step,project,replay} from "../src/rules/engine.js";
import {discoveryScenarios,RULES6} from "../src/discovery-profiles.js";
import {ledgerFor} from "../src/profiles.js";
import {chooseBot} from "../src/bot.js";
import {decision,advance,emptyTurn} from "../src/schedule.js";
import {inventory6} from "../src/rules/discovery/geometry.js";
import {seeded} from "./scenario.js";
const level=process.env.BOT_LEVEL??"Medium",seedOffset=Number(process.env.SEED_OFFSET??0);
assert.ok(["Easy","Medium","Hard"].includes(level));
const digest=s=>createHash("sha256").update(JSON.stringify(s)).digest("hex");
// Record every actually imported local source module (including this runner),
// not just a version label. Recheck at the end so concurrent edits cannot be
// silently presented as qualification of a different code snapshot.
function sourceDigest(){
 const root=fileURLToPath(new URL("../",import.meta.url)),seen=new Map(),todo=[new URL(import.meta.url)];
 while(todo.length){
  const url=todo.pop(),path=fileURLToPath(url),name=relative(root,path);if(seen.has(name))continue;
  const content=readFileSync(url);seen.set(name,createHash("sha256").update(content).digest("hex"));
  for(const match of content.toString().matchAll(/\bfrom\s+["'](\.[^"']+)["']|(?:^|\n)\s*import\s+["'](\.[^"']+)["']/g)){
   const ref=match[1]??match[2];todo.push(new URL(ref,url));
  }
 }
 return {files:seen.size,sha256:digest([...seen].sort(([a],[b])=>a.localeCompare(b)))};
}
const frozenSource=sourceDigest();
console.log("SOURCE",level,JSON.stringify(frozenSource));
let games=0,commands=0;
function invariant(s,bank,spec){
 const d=s.discovery,seats=s.config.seats,large=seats>4;
 for(const [k,n] of Object.entries(bank))assert.equal(s.bank[k]+s.players.reduce((sum,p)=>sum+p.hand[k],0),n,"Resource conservation "+k);
 assert.ok(d.credits.every(n=>Number.isInteger(n)&&n>=0),"Credits integer nonnegative");
 const holds=[...Object.values(d.rovers),...Object.values(d.depots)],cargo=holds.flatMap(r=>r.cargo);
 for(const r of holds)assert.ok(r.cargo.reduce((n,c)=>n+Number(["colonist","meteorite"].includes(c.kind))+1,0)<=2,"Cargo capacity");
 const visibleMeteorites=Object.values(d.sites).filter(x=>x.meteorite).map(x=>x.meteorite),siteCrews=Object.values(d.sites).flatMap(x=>x.crews??[]);
 const ids=[...cargo,...visibleMeteorites,...siteCrews].map(x=>x.id);
 assert.equal(new Set(ids).size,ids.length,"No duplicate physical cargo/Crew");
 if(spec.capabilities.recovery)assert.equal(d.meteoriteSupply+visibleMeteorites.length+cargo.filter(x=>x.kind==="meteorite").length,RULES6.meteorites[large?1:0],"Meteorite stock");
 if(spec.capabilities.innovation){
  assert.equal(d.prototypeSupply+cargo.filter(x=>x.kind==="prototype").length+(d.prototypeDelivered??0)+(d.prototypeDiscarded??0),RULES6.prototypes[large?1:0],"Prototype stock");
  for(const site of Object.values(d.sites).filter(x=>x.kind==="research-station"))assert.equal(new Set(site.crews.map(c=>c.owner)).size,site.crews.length,"Unique station entitlement");
 }
 const occupancy={};for(const r of Object.values(d.rovers))if(!r.inTransit)occupancy[r.edge]=(occupancy[r.edge]??0)+1;else{
  assert.equal(d.movement?.selected,r.id,"Only selected Rover can be in transit");
  assert.equal(r.owner,d.movement?.actor,"Transit owned by active mover");
 }
 assert.ok(Object.values(occupancy).every(n=>n<=2),"No crowded settled edge");
 for(const p of s.players){
  const stock=inventory6(s,p.id);
  assert.ok(Object.values(stock).every(n=>Number.isInteger(n)&&n>=0),"No depleted player supply");
 }
 for(const t of Object.values(d.missions)){
  assert.ok(t.positions.every(n=>Number.isInteger(n)&&n>=0&&n<=t.steps),"Mission track bounded");
  const max=Math.max(...t.positions);
  if(max===0)assert.equal(t.leader,null);else{
   assert.equal(t.positions[t.leader],max);
   const ties=t.positions.flatMap((n,id)=>n===max?[id]:[]);
   if(t.arrivals)assert.equal(t.arrivals[t.leader],Math.min(...ties.map(id=>t.arrivals[id])),"Earliest tied leader");
  }
 }
 if(s.scenario.survey){const x=s.scenario.survey,ids=[...x.pool,...x.spent,...x.hands.flat()].map(x=>x.id);
  assert.equal(ids.length+(x.contaminatedHolder!==null?1:0),large?44:30);assert.equal(ids.length,new Set(ids).size);}
}
for(const spec of discoveryScenarios)for(const seats of [3,4,5,6]){
 if(process.argv[2]&&!(spec.id+":"+seats).startsWith(process.argv[2]))continue;
 const config={gameType:"discovery",scenarioId:spec.id,seats,mode:"variable",rulesetVersion:1,mapRevision:spec.mapRevision},
  seed=200+seats+seedOffset,randomSeed=22+seats+seedOffset,random=seeded(randomSeed),draw=seeded(seed),bank=ledgerFor(config).caps;
 let s,previous,initialHidden=0,memory=emptyTurn(),a,actor,maxTurn=0,turnSteps=0;const actions={};
 try{
  s=createIsolatedV6(config,draw);previous=s.active;initialHidden=s.tiles.filter(t=>t.resource==="unknown").length;invariant(s,bank,spec);
  while(s.phase!=="finished"&&s.turn<1200&&s.revision<16000){
   actor=decision(s);const view=project(s,actor),observer=project(s,null);
   assert.equal(decision(observer),actor);assert.ok(view.actions.length,"No legal actions");
   assert.ok(view.players.every(p=>p.id===actor||!p.hand&&!p.cards),"No other hand");
   assert.equal(observer.actions.length,0,"No spectator commands");
   assert.equal(view.discovery.privateFog,undefined);assert.equal(observer.discovery.privateFog,undefined);
   if(previous!==s.active){memory=emptyTurn();previous=s.active;maxTurn=Math.max(maxTurn,turnSteps);turnSteps=0;}
   a=chooseBot(view,actor,level,memory,()=>random(100000)/100000);assert.ok(a,"No bot choice");
   actions[a.type]=(actions[a.type]??0)+1;turnSteps++;
   s=step(s,{version:6,id:"c"+s.revision,revision:s.revision,actor,action:a},draw);
   memory=advance(memory,a);invariant(s,bank,spec);
   if(s.revision%1000===0)console.log("checkpoint",level,spec.id,seats,s.turn,s.revision,s.players.map(p=>p.points));
  }
  assert.equal(s.phase,"finished","Game must finish");
  const r=replay(s);assert.deepEqual(r,s,"Exact replay");
  const missionPositions=Object.fromEntries(Object.entries(s.discovery.missions).map(([k,t])=>[k,t.positions]));
  console.log("RESULT",level,spec.id,seats,JSON.stringify({seed,randomSeed,turns:s.turn,commands:s.revision,winner:s.winner,
    points:s.players.map(p=>p.points),missions:missionPositions,found:actions.discoveryFound??0,reveals:initialHidden-s.tiles.filter(t=>t.resource==="unknown").length,
    captures:Object.values(s.discovery.sites).filter(t=>t.captured).length,delivered:actions.discoveryDeliverCargo??0,maxTurnSteps:Math.max(maxTurn,turnSteps),sha256:digest(s),actions}));
  games++;commands+=s.revision;
 }catch(e){console.error("FAILED",level,spec.id,seats,s?.phase,s?.turn,s?.revision,actor,a,e.stack);process.exitCode=1;}
}
console.log("TOTAL",level,games,commands);
const finalSource=sourceDigest();console.log("SOURCE_END",level,JSON.stringify(finalSource));
assert.deepEqual(finalSource,frozenSource,"Discovery sources changed during qualification");
