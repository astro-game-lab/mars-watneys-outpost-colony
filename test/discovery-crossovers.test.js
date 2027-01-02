import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV6,legal,step,project} from '../src/rules/engine.js';
import {graph6,map6,roadChoices6,roverBuildChoices,inventory6,vertexTiles} from '../src/rules/discovery/geometry.js';
import {allowedDiscoveryVertex,allowedDiscoveryRoad} from '../src/rules/discovery/crossover.js';
import {placeRover} from '../src/rules/discovery/movement.js';
import {surveyActions,surveyStep,surveyView,sampleCost} from '../src/rules/prosperity/survey.js';
import {unitActions,destinations} from '../src/rules/units.js';
import {catalogue,playProgress,resolveProgress} from '../src/rules/progress.js';
import {deal} from '../src/rules/card-stock.js';
import {event} from '../src/rules/development.js';
import {seeded} from './scenario.js';
const make=(scenarioId,seats=3)=>{const s=createIsolatedV6({gameType:'discovery',scenarioId,seats,mode:'variable',rulesetVersion:1,mapRevision:2027},seeded(303));s.phase='action';s.active=0;s.turn=4;return s};
const fund=(s,id,bundle)=>{for(const[k,n]of Object.entries(bundle)){s.bank[k]-=n;s.players[id].hand[k]+=n}};
const give=(s,id,kind)=>{const d=catalogue.find(d=>d.key===kind),pile=s.progressStock.piles[d.pile],i=pile.findIndex(k=>s.progressStock.cards[k].key===kind);assert.ok(i>=0);const [cardId]=pile.splice(i,1);pile.unshift(cardId);assert.ok(deal(s.progressStock,id,d.pile));return cardId};
const play=(s,key)=>playProgress(s,0,{type:'playProgress',cardId:give(s,0,key)});
const choose=(s,target)=>resolveProgress(s,0,{type:'progressChoose',choiceId:s.progressFlow.id,target},()=>0);
function samples(s){const x=s.scenario.survey;for(const value of [3,3,1]){const i=x.pool.findIndex(t=>t.value===value);assert.ok(i>=0);x.hands[0].push(...x.pool.splice(i,1))}}
for(const seats of [3,6])test('Survey Expedition rewards conserve stock / '+seats,()=>{
 const s=make('survey-expedition',seats),v=map6(s).starts.coastalVertices[0];
 s.buildings[v]={owner:0,kind:'depot'};s.discovery.depots[v]={owner:0,cargo:[]};
 const e=roverBuildChoices(s,0)[0];assert.ok(e);
 samples(s);
 const actions=()=>surveyActions(s,0,roadChoices6(s,0));
 assert.equal(sampleCost(s,'movement'),7);
 assert.ok(!actions().some(a=>['removePirate','development'].includes(a.reward)));
 const free=actions().find(a=>a.reward==='road'&&a.vertex===v);assert.ok(free);
 const before=inventory6(s,0).rover;surveyStep(s,0,free,()=>0);
 assert.equal(inventory6(s,0).rover,before-1);
 const rover=Object.values(s.discovery.rovers)[0];assert.equal(rover.edge,free.edge);
 samples(s);const extra=actions().find(a=>a.reward==='movement'&&a.rover===rover.id);assert.ok(extra);
 surveyStep(s,0,extra,()=>0);assert.deepEqual(s.discovery.bonusRovers,[rover.id]);
 samples(s);assert.ok(!actions().some(a=>a.reward==='movement'&&a.rover===rover.id));
 s.scenario.survey.contaminatedHolder=0;assert.equal(surveyView(s,null).winTargets[0],s.goal+1);assert.ok(!('mySamples'in surveyView(s,null)));
});
test('Martian Renaissance medicine exposes Depot and Outpost paths separately',()=>{
 const s=make('martian-renaissance'),v=map6(s).starts.coastalVertices[0];s.buildings[v]={owner:0,kind:'habitat'};fund(s,0,{F:1,W:2});
 play(s,'expansion');assert.ok(s.progressFlow.targets.includes(v));assert.ok(s.progressFlow.targets.includes('depot|'+v));
 choose(s,'depot|'+v);assert.equal(s.buildings[v].kind,'depot');assert.deepEqual(s.discovery.depots[v],{owner:0,cargo:[]});assert.equal(s.players[0].hand.F,0);assert.equal(s.players[0].hand.W,1);
 const t=make('martian-renaissance');t.buildings[v]={owner:0,kind:'habitat'};fund(t,0,{F:1,W:2});play(t,'expansion');choose(t,v);assert.equal(t.buildings[v].kind,'base');assert.equal(t.players[0].hand.W,0);assert.ok(!t.discovery.depots[v]);
});
test('Renaissance Guardians and free Road Engineering never cross unknown terrain',()=>{
 const s=make('martian-renaissance'),g=graph6(s),edge=Object.keys(g.edges).find(e=>allowedDiscoveryRoad(s,0,e));assert.ok(edge);s.roads[edge]=0;fund(s,0,{O:1,W:1});
 assert.ok(unitActions(s,s.players[0]).some(a=>a.type==='deploy'&&g.edges[edge].ends.includes(a.vertex)));
 const fog=Object.keys(g.vertices).find(v=>vertexTiles(g,v).some(t=>s.tiles.find(x=>x.id===t)?.resource==='unknown'));assert.ok(fog);assert.equal(allowedDiscoveryVertex(s,0,fog),false);
 for(const e of Object.keys(g.edges).filter(e=>g.edges[e].ends.includes(fog)))s.roads[e]=0;
 assert.ok(!unitActions(s,s.players[0]).some(a=>a.type==='deploy'&&a.vertex===fog));
 play(s,'route-engineering');assert.ok(s.progressFlow.targets.filter(t=>t!=='done').every(e=>allowedDiscoveryRoad(s,0,e)));assert.ok(s.progressFlow.targets.every(e=>e==='done'||g.edges[e]));
});

const send=(s,a)=>step(s,{version:6,id:'crossover:'+s.revision,actor:0,revision:s.revision,action:a},()=>0);
test('Renaissance Taxation routes through the authoritative Pirate continuation (not a land pirate)',()=>{
 let s=make('martian-renaissance');
 const cardId=give(s,0,'levy');assert.ok(legal(s,0).some(a=>a.type==='playProgress'&&a.cardId===cardId));
 s=send(s,{type:'playProgress',cardId});assert.equal(s.phase,'discoveryPirate');
 const option=legal(s,0).find(a=>a.type==='discoveryPirate');assert.ok(option);
 s=send(s,option);assert.equal(s.discovery.pirate.owner,0);assert.equal(s.discovery.pirate.hex,option.tile);assert.equal(s.phase,'action');assert.equal(s.pirate,null);
});
test('Renaissance raid counts Outposts and Guardians, excluding Depots and Rover Crews',()=>{
 const s=make('martian-renaissance'),v=map6(s).starts.coastalVertices[0],u=map6(s).starts.homeVertices.find(x=>x!==v);
 s.buildings[v]={owner:0,kind:'depot'};s.discovery.depots[v]={owner:0,cargo:[{kind:'crew',id:'test-crew'}]};s.buildings[u]={owner:0,kind:'base'};
 const g=Object.keys(graph6(s).vertices).find(x=>!s.buildings[x]&&allowedDiscoveryVertex(s,0,x));s.units[g]={owner:0,rank:1,ready:true,id:'test-guardian'};
 s.lastRoll={};s.dice=[2,3];s.raid.position=6;event(s,()=>3);
 assert.equal(s.raid.arrivals,1);assert.equal(s.lastRoll.raid.attack,1);assert.equal(s.lastRoll.raid.defense,1);assert.equal(s.units[g].ready,false);assert.equal(s.pirate,null);
});
