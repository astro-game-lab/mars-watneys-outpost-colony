import test from 'node:test';import assert from 'node:assert/strict';
import {create,createIsolatedV6,legal,project,step,replay,inventory} from '../src/rules/engine.js';
import {discoveryScenarios,RULES6} from '../src/discovery-profiles.js';import {rulesFor,resolveProfile,ledgerFor} from '../src/profiles.js';
import {seeded} from './scenario.js';
const cfg=(spec,seats)=>({gameType:'discovery',scenarioId:spec.id,seats,mode:'variable',rulesetVersion:1,mapRevision:2027});
const send=(s,a,draw)=>step(s,{version:6,id:'fixture-'+s.revision,actor:s.active,revision:s.revision,action:a},draw);
const digest=JSON.stringify;
test('Discovery registry is pinned and isolated from untrusted activation',()=>{
 for(const spec of discoveryScenarios)for(const n of [3,4,5,6]){const c=cfg(spec,n),p=resolveProfile(c);assert.equal(p.version,6);assert.ok(Object.isFrozen(p.capabilities));assert.equal(p.goal,spec.goal);assert.equal(rulesFor(c).enabled,false);assert.throws(()=>create(c));for(const bad of [{version:5},{mapRevision:2026},{mode:'fixed'},{seats:2},{rulesetVersion:2},{profileId:'other'}])assert.throws(()=>resolveProfile({...c,...bad}));}
});
for(const spec of discoveryScenarios)for(const seats of [3,4,5,6])test(`${spec.name} / ${seats}: exact opening, stock, projection and replay`,()=>{
 const c=cfg(spec,seats),draw=seeded(78);let s=createIsolatedV6(c,seeded(271));const initial=structuredClone(s);assert.equal(s.discovery.credits.every(n=>n===2),true);assert.equal(s.tiles.filter(t=>t.resource==='unknown').length,Object.values(s.discovery.privateFog).reduce((n,p)=>n+p.faces.length,0));
 const invalid={version:6,id:'bad',actor:s.active,revision:1,action:{type:'start'}};assert.throws(()=>step(s,invalid,draw));assert.deepEqual(s,initial);
 while(s.phase!=='roll'&&s.revision<50){const actions=legal(s,s.active);assert.ok(actions.length,s.phase);const a=actions[0];s=send(s,a,draw);}
 assert.equal(s.phase,'roll');assert.equal(Object.keys(s.buildings).length,2*seats);assert.equal(Object.keys(s.discovery.rovers).length,seats);assert.equal(Object.keys(s.discovery.depots).length,seats);assert.equal(Object.keys(s.roads).length,seats);
 for(const p of s.players){const stock=inventory(s,p.id);assert.equal(stock.depot,3);assert.equal(stock.rover,2);assert.equal(stock.colonist,1);assert.ok(Object.entries(stock).filter(([,v])=>typeof v==='number').every(([,n])=>n>=0));}
 for(const k of ledgerFor(c).keys)assert.equal(s.bank[k]+s.players.reduce((n,p)=>n+p.hand[k],0),ledgerFor(c).caps[k]);
 assert.deepEqual(replay(s),s);const neutral=project(s,null),seat=project(s,0);assert.equal(neutral.version,6);assert.equal(neutral.actions.length,0);assert.ok(!neutral.layout&&!neutral.discovery.privateFog&&!neutral.discovery.mintNumbers&&!neutral.discovery.setup);assert.equal(neutral.geometry.tiles.length,s.tiles.length);assert.ok(neutral.players.every(p=>!p.hand&&!p.cards));assert.ok(seat.players[0].hand&&!seat.players[1].hand);
 for(const track of Object.values(neutral.discovery.missions))assert.equal(track.positions.length,seats);
 const old=digest(s);assert.throws(()=>step(s,{version:6,id:'fixture-0',actor:s.active,revision:s.revision,action:{type:'roll'}},draw));assert.equal(digest(s),old);
});

test('Discovery movement boundary resets bot turn memory without changing legacy end',async()=>{
 const {advance,emptyTurn}=await import('../src/schedule.js');
 assert.deepEqual(advance({steps:27,offered:true},{type:'discoveryEndMovement'}),emptyTurn());
 assert.deepEqual(advance({steps:27,offered:true},{type:'end'}),emptyTurn());
 assert.deepEqual(advance({steps:27,offered:true},{type:'discoveryFinishRover'}),{steps:28,offered:true});
});

test('Persisted Discovery states reject malformed or missing profile/rules/map pins before command and projection',()=>{
 const canonical=createIsolatedV6(cfg(discoveryScenarios[0],3),seeded(314));
 const draw=seeded(12),before=digest(canonical);
 for(const [key,bad] of [['profileId','discovery/unknown/3/variable/v1'],['rulesetVersion',2],['mapRevision',2026],['profileId',undefined],['rulesetVersion',undefined],['mapRevision',undefined]]){
  const broken=structuredClone(canonical);
  if(bad===undefined)delete broken.config[key];else broken.config[key]=bad;
  assert.throws(()=>step(broken,{version:6,id:'pin',actor:0,revision:0,action:{type:'start'}},draw));
  assert.throws(()=>project(broken,0));
 }
 assert.equal(digest(canonical),before);
});
