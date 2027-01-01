import {test} from 'node:test';
import assert from 'node:assert/strict';
import {activeVersion,resolveProfile,rulesFor,ledgerFor} from '../src/profiles.js';
import {prosperityScenarios,prosperitySpec,RULES5} from '../src/prosperity-profiles.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {createV5State} from '../src/rules/prosperity/state.js';
import {beginPhases,completePhase,currentPhase,newPhaseFlow,phaseProjection} from '../src/rules/prosperity/phases.js';
const config=(p,seats)=>({gameType:'prosperity',scenarioId:p.id,seats,mode:'variable',rulesetVersion:1,mapRevision:p.mapRevision});
test('Prosperity registry covers ten approved scenarios for all four counts, gated and pinned',()=>{
 assert.equal(prosperityScenarios.length,10);
 const keys=new Set();
 for(const p of prosperityScenarios)for(const seats of [3,4,5,6]){
  const c=config(p,seats),r=resolveProfile(c);assert.equal(r.version,5);assert.equal(r.goal,p.goal);assert(!keys.has(r.profileId));keys.add(r.profileId);
  assert.equal(r.placement.types[1],p.capabilities.initialOutpost?'base':'habitat');
  assert.equal(ledgerFor(c).keys.length,p.capabilities.commodities?8:5);
  assert.throws(()=>activeVersion(c),/Unsupported version/);
  assert.throws(()=>resolveProfile({...c,mapRevision:2025}),/revision/);
  assert.throws(()=>resolveProfile({...c,mode:'fixed'}),/setup/);
 }
 assert.equal(keys.size,40);
 assert.throws(()=>rulesFor({gameType:'prosperity',scenarioId:'bogus'}),/Unknown Prosperity/);
});
test('all 40 profile maps are stable across 20 seeds with valid graph incidence and feature placement',()=>{
 for(const p of prosperityScenarios)for(const seats of [3,4,5,6])for(let seed=1;seed<=20;seed++){
   const c=config(p,seats),a=prosperityMap(c,seed);
   assert.deepEqual(prosperityMap(c,seed),a);
   const g=a.graph,ids=new Set(g.tiles.map(t=>t.id));
   assert.equal(g.tiles.length,ids.size); assert.equal(a.assignment.length,ids.size);assert(g.initial.length>=seats*3);
   for(const e of Object.values(g.edges)){assert(e.tiles.every(id=>ids.has(id)));for(const v of e.ends)assert(g.incident[v].includes(e.id));}
   assert.equal(a.stations.length,seats>4?11:9);
   const used=new Set();
   for(const port of a.stations){for(const v of g.edges[port.edge].ends){assert(!used.has(v));used.add(v);}}
   if(p.capabilities.samples){
     assert.equal(a.public.surveySites.length,seats>4?8:6);
     assert.equal(a.public.surveyBasins.length,seats>4?2:1);
     for(const site of a.public.surveySites){
       assert.equal(site.vertices.length,3);assert.equal(site.edges.length,2);assert(!site.edges.some(e=>a.stations.some(x=>x.edge===e)));
       const [x,y]=site.center, corners=[[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]].map(([a,b])=>'v'+(x+a)+','+(y+b));
       assert.deepEqual(corners.filter(v=>v in a.graph.vertices).sort(),site.vertices.toSorted());
       assert(!a.graph.tiles.some(t=>t.x===x&&t.y===y));
       assert.deepEqual(corners.map((v,i)=>'e'+[v,corners[(i+1)%6]].sort().join('/')).filter(e=>e in a.graph.edges).sort(),site.edges.toSorted());
     }
   }
   if(p.capabilities.canyons){assert(a.public.bridgeSites.every(e=>g.edges[e]));assert.equal(a.public.canyonPaths.length,seats>4?3:2);}
   if(p.capabilities.carriers){assert.equal(a.public.carrierOrigins.length,(seats>4?2:1)*3);for(const o of a.public.carrierOrigins)assert.deepEqual(g.edges[o.edge].ends.toSorted(),[o.from,o.to].toSorted());}
   if(p.capabilities.invasion){assert(a.public.occupationSites.every(t=>ids.has(t)));assert.equal(a.public.guardianPosts.length,seats>4?2:1);}
   if(p.capabilities.freight){assert.equal(Object.keys(a.public.facilitySites).length,seats>4?7:3);assert.equal(new Set(a.obstacles).size,3);for(const f of Object.values(a.public.facilitySites))assert(f.spokes.every(v=>g.vertices[v]));}
 }
});
test('isolated v5 states initialize only applicable private ledgers and replay setup random tape',()=>{
 for(const p of prosperityScenarios)for(const seats of [3,4,5,6]){
  const c=config(p,seats);let seed=723;const draw=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
  const a=createV5State(c,draw);let at=0;const b=createV5State(a.config,()=>a.initial[at++]);
  assert.equal(at,a.initial.length);assert.deepEqual(a,b);
  assert.equal(a.version,5);assert.equal(a.players.length,seats);assert.equal(a.goal,p.goal);assert.equal(a.revision,0);
  assert.equal(!!a.scenario.survey,p.capabilities.samples);assert.equal(!!a.scenario.credits,p.capabilities.credits);assert.equal(!!a.scenario.freight,p.capabilities.freight);assert.equal(!!a.progressStock,p.capabilities.progress);
  if(a.scenario.survey)assert.equal(a.scenario.survey.pool.length,seats>4?44:30);
  if(a.scenario.freight){assert.equal(a.scenario.freight.obstacles.length,3);assert(a.scenario.freight.haulers.every(h=>h.level===1&&h.cargo===null));} // rewritten below
 }
});
test('v5 mandatory phase queue preserves actor, turn and resume and rejects duplicate choices',()=>{
 let q=beginPhases(newPhaseFlow(),6,2,7,'end',[{actor:1,kind:'carrier-bid',payload:{private:9}},{actor:2,kind:'carrier-place'}]);
 let a=currentPhase(q);assert.equal(a.actor,1);assert(!('payload' in phaseProjection(q,1)));
 const legal=()=>[{pass:true}];
 assert.throws(()=>completePhase(q,2,7,a.id,{pass:true},legal));
 assert.throws(()=>completePhase(q,1,8,a.id,{pass:true},legal));
 const first=completePhase(q,1,7,a.id,{pass:true},legal);
 assert.equal(first.resume,null);q=first.flow;
 assert.throws(()=>completePhase(q,1,7,a.id,{pass:true},legal));
 const second=completePhase(q,2,7,currentPhase(q).id,{pass:true},legal);
 assert.deepEqual(second.resume,{phase:'end',actor:2,turn:7});assert.equal(second.flow.queue.length,0);
});

test('all 40 scenario profiles pass legal setup commands and exact recorded opening replay',async()=>{
 const {createIsolatedV5,step,legal,replay,project}=await import('../src/rules/engine.js');
 let seed=142;const draw=n=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n);
 for(const spec of prosperityScenarios)for(const seats of [3,4,5,6]){
  let s=createIsolatedV5(config(spec,seats),draw);
  for(let n=0;n<100&&s.phase!=='roll';n++){
   const a=legal(s,s.active)[0];assert(a,spec.id+' stuck '+s.phase);
   s=step(s,{version:5,id:'c'+s.revision,actor:s.active,revision:s.revision,action:a},draw);
  }
  assert.equal(s.phase,'roll',spec.id);assert.deepEqual(replay(s),s);
  assert.equal(project(s,null).version,5);assert(!project(s,null).players.some(p=>'hand' in p));
 }
});
