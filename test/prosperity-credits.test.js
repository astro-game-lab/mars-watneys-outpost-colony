import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV5,step,legal,project} from '../src/rules/engine.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {credits,changeCredits,wealthPoints} from '../src/rules/prosperity/credits.js';
const make=(seats=3)=>createIsolatedV5({gameType:'prosperity',scenarioId:'canyons',seats,mode:'variable',rulesetVersion:1,mapRevision:2026},n=>Math.min(1,n-1));
const cmd=(s,actor,action)=>step(s,{version:5,id:'test-'+s.revision,actor,revision:s.revision,action},n=>0);
const fund=(s,id,k,n)=>{s.bank[k]-=n;s.players[id].hand[k]+=n;};
test('credits and wealth correctly recompute ties and independent currency',()=>{
 let s=make();
 assert.deepEqual(s.players.map(p=>wealthPoints(s,p.id)),[-2,-2,-2]);
 changeCredits(s,0,2);changeCredits(s,1,2);
 assert.deepEqual(s.players.map(p=>wealthPoints(s,p.id)),[0,0,-2]);
 changeCredits(s,0,1);
 assert.deepEqual(s.players.map(p=>wealthPoints(s,p.id)),[1,0,-2]);
 s.phase='action';s.active=0;fund(s,0,'P',4);
 let a=legal(s,0).find(c=>c.type==='creditExchange'&&c.resource==='P'&&c.rate===4);assert(a);
 s=cmd(s,0,a);assert.equal(credits(s,0),4);assert.equal(s.players[0].hand.P,0);
 for(let i=0;i<2;i++){s=cmd(s,0,legal(s,0).find(c=>c.type==='creditBuy'&&c.resource==='M'));}
 assert.equal(credits(s,0),0);assert(!legal(s,0).some(a=>a.type==='creditBuy'));
 assert.equal(s.players[0].hand.M,2);
 assert.deepEqual(project(s,null).creditStatus.balances,[0,2,0]);
});
test('bridges are predefined, connected, priced and counted separately from roads',()=>{
 let s=make(),m=prosperityMap(s.config,s.layout),edge=m.public.bridgeSites[0],v=m.graph.edges[edge].ends[0];
 s.active=0;s.phase='action';s.buildings[v]={owner:0,kind:'habitat'};
 fund(s,0,'P',3);fund(s,0,'M',4);
 let a=legal(s,0).find(c=>c.type==='bridge'&&c.edge===edge);assert(a);
 assert(!legal(s,0).some(c=>c.type==='road'&&c.edge===edge));
 s=cmd(s,0,a);
 assert.equal(s.players[0].hand.P,2);assert.equal(s.players[0].hand.M,2);
 assert.equal(credits(s,0),3);assert.equal(s.roads[edge],0);
 assert.equal(project(s,0).players[0].inventory.bridge,2);
 assert.equal(project(s,0).players[0].inventory.road,15);
 assert(!legal(s,0).some(c=>c.type==='bridge'&&c.edge===edge));
});
test('mixed player trade settles Credits without contaminating resource hand or discard',()=>{
 let s=make();s.phase='action';s.active=0;changeCredits(s,0,4);fund(s,1,'F',2);
 s=cmd(s,0,{type:'offer',give:{credits:2},want:{F:1}});
 assert.equal(s.phase,'trade');s=cmd(s,1,{type:'accept'});
 assert.equal(s.phase,'action');assert.deepEqual(s.scenario.credits.balances,[2,2,0]);
 assert.equal(s.players[0].hand.F,1);assert(!('credits' in s.players[0].hand));
});
