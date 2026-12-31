import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV5,legal,step,project} from '../src/rules/engine.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {surveyProduction,surveyStarting,surveyActions} from '../src/rules/prosperity/survey.js';
const cfg={gameType:'prosperity',scenarioId:'field-survey',seats:3,mode:'variable',rulesetVersion:1,mapRevision:2026};
const rnd=n=>0;
const make=()=>createIsolatedV5(cfg,n=>Math.min(1,n-1));
const cmd=(s,actor,action,draw=rnd)=>step(s,{version:5,id:'test-'+s.revision,revision:s.revision,actor,action},draw);
test('setup Survey award, independent token inventory, cap and private projection',()=>{
 let s=make(),m=prosperityMap(s.config,s.layout),v=m.public.surveySites[0].vertices[0],site=m.public.surveySites[0];
 const x=s.scenario.survey;
 x.pool=[{id:'contaminated',value:0},{id:'setup-token',value:1}];
 surveyStarting(s,0,v,rnd);
 assert.equal(x.hands[0].length,1);
 s.active=0;s.phase='action';s.buildings[v]={owner:0,kind:'base'};
 surveyProduction(s,site.number,rnd);
 assert.equal(x.contaminatedHolder,0);
 assert.equal(project(s,null).survey.winTargets[0],11);
 assert(!('mySamples' in project(s,null).survey));
 assert(!('pool' in project(s,0).survey));
 assert.equal(project(s,0).survey.mySamples[0].value,1);
});
test('cap replacement is actor-bound, one per turn, and contamination is not a valued token',()=>{
 let s=make(),m=prosperityMap(s.config,s.layout),site=m.public.surveySites[0],x=s.scenario.survey;
 x.hands[1]=Array.from({length:7},(_,i)=>({id:'h'+i,value:1}));
 x.pool=[{id:'draw-token',value:3}];s.phase='action';s.turn=4;s.buildings[site.vertices[0]]={owner:1,kind:'base'};
 assert(surveyProduction(s,site.number,rnd)); assert.equal(s.phase,'prosperity');
 assert.equal(legal(s,0).length,0);
 const a=legal(s,1).find(a=>a.token==='h0');
 s=cmd(s,1,a);assert.equal(s.phase,'action');assert.equal(s.scenario.survey.hands[1].length,7);
 assert(s.scenario.survey.hands[1].some(t=>t.id==='draw-token'));
 assert.equal(s.scenario.survey.replacedTurn[1],4);
 assert.equal(surveyProduction(s,site.number,rnd),false);
});
test('individual indivisible payment, public target and transfer eligibility',()=>{
 let s=make();s.active=0;s.phase='action';s.turn=1;s.players[0].points=2;s.players[1].points=3;
 const x=s.scenario.survey;x.hands[0]=[{id:'a',value:1},{id:'b',value:3},{id:'c',value:3}];x.contaminatedHolder=0;
 const a=surveyActions(s,0,[]).find(a=>a.reward==='development'&&a.pay==='a,b,c');
 assert(a);assert.throws(()=>cmd(s,0,{...a,pay:'a,a,b,c'}));
 s=cmd(s,0,a);assert.equal(s.scenario.survey.hands[0].length,0);assert.equal(s.players[0].cards.length,1);
 // Score recalculation uses actual structures; a transfer is legal on equal score.
 const transfer=legal(s,0).find(a=>a.type==='transferContamination'&&a.victim===1);
 assert(transfer);s=cmd(s,0,transfer);assert.equal(s.scenario.survey.contaminatedHolder,1);
 assert.deepEqual(project(s,null).survey.winTargets,[10,11,10]);
});
