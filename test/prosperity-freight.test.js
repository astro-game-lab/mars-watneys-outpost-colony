import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV5,step,legal,project} from '../src/rules/engine.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {freightPoints,freightPaths} from '../src/rules/prosperity/freight.js';
const make=(seats=3)=>createIsolatedV5({gameType:'prosperity',scenarioId:'freight',seats,mode:'variable',rulesetVersion:1,mapRevision:2026},n=>Math.min(1,n-1));
const cmd=(s,id,a,draw=n=>0)=>step(s,{version:5,id:'x'+s.revision,actor:id,revision:s.revision,action:a},draw);
test('Hauler enters facility plaza, picks up, delivers only matching cargo and gets correct public reward',()=>{
 let s=make(),m=prosperityMap(s.config,s.layout),z=s.scenario.freight,h=z.haulers[0];
 s.active=0;s.phase='action';s.turn=1;
 const mine=Object.values(m.public.facilitySites).find(f=>f.type==='mine'),assembly=Object.values(m.public.facilitySites).find(f=>f.type==='assembly');
 h.position=mine.spokes[0];z.pools.mine=[{id:'cargo-ore',cargo:'ore'}];
 s=cmd(s,0,{type:'end'});let a=legal(s,0).find(c=>c.type==='freightMove'&&c.to===mine.center);assert(a);
 s=cmd(s,0,a);assert.equal(s.scenario.freight.haulers[0].cargo.cargo,'ore');assert.equal(s.scenario.freight.haulers[0].movement,0);
 assert.equal(project(s,null).freight.haulers[0].destination,'assembly');assert(!('pools' in project(s,null).freight));
 s=cmd(s,0,legal(s,0).find(c=>c.type==='freightFinish'));assert.equal(s.active,1);
 // Fixture: simulate subsequent approach to the accepting facility.
 s.active=0;s.phase='action';s.scenario.freight.haulers[0].position=assembly.spokes[0];
 s=cmd(s,0,{type:'end'});a=legal(s,0).find(c=>c.type==='freightMove'&&c.to===assembly.center);assert(a);
 s=cmd(s,0,a);
 assert.equal(freightPoints(s,0),1);assert.equal(s.scenario.credits.balances[0],6);
 assert.equal(s.scenario.freight.haulers[0].delivered.length,1);
 assert(!legal(s,0).some(a=>a.type==='freightMove'));
});
test('movement path quote charges toll exactly and controls extra movement',()=>{
 let s=make(),g=prosperityMap(s.config,s.layout).graph,h=s.scenario.freight.haulers[0];
 s.active=0;s.phase='action';s.turn=1;
 const e=Object.values(g.edges).find(e=>!e.spoke&&!s.scenario.freight.obstacles.some(o=>o.edge===e.id));
 h.position=e.ends[0];s.roads[e.id]=1;s.players[0].cards=[{kind:'doubleShift',turn:0}];
 s=cmd(s,0,{type:'doubleShift'});s=cmd(s,0,{type:'end'});
 const a=legal(s,0).find(c=>c.type==='freightMove'&&c.path===e.id);
 assert(a);assert.equal(a.mp,1);assert.equal(a.toll,1);
 assert.throws(()=>cmd(s,0,{...a,toll:0}));
 s=cmd(s,0,a);assert.deepEqual(s.scenario.credits.balances,[4,6,5]);
 s=cmd(s,0,legal(s,0).find(a=>a.type==='freightFinish'));
 assert.equal(s.phase,'prosperity');assert.equal(s.scenario.freight.haulers[0].movement,4);
 s=cmd(s,0,legal(s,0).find(a=>a.type==='freightFinish'));assert.equal(s.phase,'roll');
});
test('Freight seven moves a distinct edge obstacle and transfers an eligible card',()=>{
 let s=make();s.phase='roll';s.turn=1;s.active=0;const g=prosperityMap(s.config,s.layout).graph;
 const e=Object.values(g.edges).find(e=>!e.spoke&&!s.scenario.freight.obstacles.some(o=>o.edge===e.id));s.roads[e.id]=1;s.players[1].hand.P=1;s.bank.P--;
 let vals=[2,3];s=cmd(s,0,{type:'roll'},n=>vals.shift()??0);
 const a=legal(s,0).find(a=>a.type==='freightObstacle'&&a.edge===e.id);assert(a);s=cmd(s,0,a);
 assert.equal(s.phase,'action');assert.equal(s.players[0].hand.P,1);assert.equal(s.scenario.freight.obstacles.find(o=>o.id===a.obstacle).edge,e.id);assert.equal(new Set(s.scenario.freight.obstacles.map(o=>o.edge)).size,3);
});
