import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV5,step,legal,project} from '../src/rules/engine.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {renderMap} from '../src/map.js';
import {marauderCount} from '../src/advanced.js';
import {colors} from '../src/art.js';
import {invasionRoll,resolveBattles,invasionPoints,conqueredBuilding} from '../src/rules/prosperity/invasion.js';
const make=(id='marauder-invasion',seats=3)=>createIsolatedV5({gameType:'prosperity',scenarioId:id,seats,mode:'variable',rulesetVersion:1,mapRevision:2026},n=>Math.min(1,n-1));
const cmd=(s,actor,action,draw=n=>0)=>step(s,{version:5,id:'k'+s.revision,actor,revision:s.revision,action},draw);
test('occupation rolls fill every duplicate coastal site and stop at three; liberation awards and loss compensation',()=>{
 let s=make('marauder-invasion',6),m=prosperityMap(s.config,s.layout);
 const twos=m.public.occupationSites.filter(id=>s.tiles.find(t=>t.id===id).number===5);assert.equal(twos.length,2);
 for(let i=0;i<4;i++)invasionRoll(s,5);
 assert(twos.every(id=>s.scenario.invasion.occupation[id]===3));
 const t=m.graph.tiles.find(t=>t.id===twos[0]);
 t.sides.slice(0,4).forEach(edge=>s.scenario.invasion.guardians[edge]={owner:0,rank:1,ready:false});
 resolveBattles(s,n=>0);assert.equal(s.scenario.invasion.occupation[t.id],undefined);
 assert.equal(s.scenario.invasion.captured[0],3);
 assert.equal(invasionPoints(s,0),1);
 assert(s.scenario.credits.balances[0]>=0);
});
test('direct seven theft is Fair, excludes Credits, and resumes action',()=>{
 let s=make();s.phase='roll';s.active=0;s.turn=1;
 s.players[1].hand.O=1;s.bank.O--;s.players[2].hand.P=1;s.bank.P--;s.players[1].losses=1;
 let rolls=[2,3];s=cmd(s,0,{type:'roll'},n=>rolls.shift()??0);
 assert.equal(s.phase,'prosperity');
 const a=legal(s,0).find(a=>a.type==='invasionTheft');assert(a);assert.equal(a.victim,2);
 s=cmd(s,0,a);assert.equal(s.phase,'action');assert.equal(s.players[0].hand.P,1);
});
test('standalone card purchase deploys at Guardian Post, movement exits Post and ends once',()=>{
 let s=make(),m=prosperityMap(s.config,s.layout);
 s.active=0;s.phase='action';s.turn=1;s.deck=['deployment'];for(const k of ['O','F','W']){s.players[0].hand[k]=1;s.bank[k]--;}
 s=cmd(s,0,{type:'buy'});assert.equal(s.phase,'prosperity');
 s=cmd(s,0,legal(s,0)[0]);assert.equal(s.phase,'action');
 let post=new Set(m.graph.tiles.find(t=>t.id===m.public.guardianPosts[0]).sides);
 assert(post.has(Object.keys(s.scenario.invasion.guardians)[0]));
 s=cmd(s,0,{type:'end'});assert.equal(s.phase,'prosperity');assert(!legal(s,0).some(a=>a.type==='invasionFinish'));
 const a=legal(s,0).find(a=>a.type==='invasionMove');assert(a);
 s=cmd(s,0,a);assert(!post.has(a.to));
 s=cmd(s,0,legal(s,0).find(a=>a.type==='invasionFinish'));assert.equal(s.phase,'roll');assert.equal(s.active,1);
});
test('Occupation credits update the actual recipient immediately on card, exchange and battle loss',()=>{
 let s=make(),m=prosperityMap(s.config,s.layout);
 s.active=0;s.phase='action';s.turn=1;s.deck=['betrayal'];
 for(const k of ['O','F','W']){s.players[0].hand[k]=1;s.bank[k]--;}
 s=cmd(s,0,{type:'buy'});
 assert.equal(project(s,0).creditStatus.balances[0],2);
 assert.deepEqual(project(s,null).creditStatus.balances,[2,0,0]);
 while(s.phase==='prosperity')s=cmd(s,0,legal(s,0)[0]);
 assert.equal(s.scenario.credits.balances[0],2);
 s.players[0].hand.F=4;s.bank.F-=4;
 s=cmd(s,0,legal(s,0).find(a=>a.type==='creditExchange'&&a.resource==='F'&&a.rate===4));
 assert.equal(project(s,0).creditStatus.balances[0],3);
 s=cmd(s,0,legal(s,0).find(a=>a.type==='creditBuy'&&a.resource==='P'));
 assert.equal(project(s,0).creditStatus.balances[0],1);
 for(const t of Object.keys(s.scenario.invasion.occupation))delete s.scenario.invasion.occupation[t];
 const t=m.graph.tiles.find(t=>m.public.occupationSites.includes(t.id));
 s.scenario.invasion.occupation[t.id]=1;
 const e=t.sides.find(k=>{const [a,b]=m.graph.edges[k].ends.map(v=>m.graph.vertices[v]);return a.x===b.x;});
 const other=t.sides.find(k=>k!==e);
 s.scenario.invasion.guardians={[e]:{owner:0,rank:1,ready:false},[other]:{owner:1,rank:1,ready:false}};
 resolveBattles(s,n=>0);
 assert.equal(s.scenario.invasion.captured[0],1);
 assert.equal(project(s,0).creditStatus.balances[0],4);
 assert.ok(project(s,1).creditStatus.balances[1]>=3);
});

test('Marauder counts in map inspection use singular only for one',()=>{
  assert.deepEqual([0,1,2,3].map(marauderCount),['0 Marauders','1 Marauder','2 Marauders','3 Marauders']);
  const s=make(), v=project(s,0), ids=v.prosperityGeometry.occupationSites;
  v.invasion.occupation={[ids[0]]:1,[ids[1]]:2,[ids[2]]:3};
  const map={};renderMap(map,v,colors.slice(0,3).map((color,id)=>({color,name:'Pilot'+id})), '', '', 0);
  assert.match(map.innerHTML,/data-chit="marauder" aria-label="1 Marauder · Produces normally"/);
  assert.match(map.innerHTML,/data-chit="marauder" aria-label="2 Marauders · Produces normally"/);
  assert.match(map.innerHTML,/data-chit="marauder" aria-label="3 Marauders · Conquered; production is blocked"/);
  assert.doesNotMatch(map.innerHTML,/1 Marauders/);
});
