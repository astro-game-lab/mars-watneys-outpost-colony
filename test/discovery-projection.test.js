import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV6,legal,step,project} from '../src/rules/engine.js';
import {discoveryScenarios} from '../src/discovery-profiles.js';
import {projectSpectator,publicEvents,publicGeometry} from '../server/spectator-projection.js';
import {graph6,map6,around,unknownAt,openEdge,adjacentEdges} from '../src/rules/discovery/geometry.js';
import {beginMovement,placeRover,cargoToken} from '../src/rules/discovery/movement.js';
import {advanceMission} from '../src/rules/discovery/missions.js';
import {beginPhases} from '../src/rules/prosperity/phases.js';
import {seeded} from './scenario.js';
const cfg=(scenarioId,seats)=>({gameType:'discovery',scenarioId,seats,mode:'variable',rulesetVersion:1,mapRevision:2027});
const newState=(scenarioId='grand-discovery',seats=3,seed=18)=>createIsolatedV6(cfg(scenarioId,seats),seeded(seed));
const json=x=>JSON.stringify(x),clone=structuredClone;
const denied=new Set(['hand','cards','resources','basic','commodities','development','held','layout','seed','initial','log','privateFog','mintNumbers','fog','deck','deckSize','available','owed','offer','lastTrade','progressChoice','choice','effect','privateIds','targets','rewardCards','stationBag','known','pendingPort','retreat','contract','token','proof','email','memory','setup','bonusRovers','pendingReveal','searchUsed','oxygenUsed','tributePaid','revealStopped','moved','chased','captureOrder','arrivals','lastReveal','lastCaptures','lastSearch','lastChase','lastDelivery','lastFound','serial','meteoriteSupply','prototypeSupply','prototypeDelivered','prototypeDiscarded','purchases','licenseUses','mySamples','payload','resume','fakeSecret']);
function audit(v){
 const inspect=(x,path='')=>{if(x&&typeof x==='object')for(const [k,y] of Object.entries(x)){assert.ok(!denied.has(k)||path==='.raid'&&k==='arrivals',`${path}.${k}`);inspect(y,`${path}.${k}`);}};
 inspect(v);assert.equal(v.version,6);assert.deepEqual(v.actions,[]);const g=v.geometry;
 assert.ok(g.tiles.every(t=>t.corners.length===6&&t.corners.every(id=>g.vertices[id]?.id===id)&&t.sides.every(id=>g.edges[id]?.id===id)&&!Object.hasOwn(t,'kind')&&!Object.hasOwn(t,'region')));
 for(const t of v.tiles)if(t.resource==='unknown'||t.resource==='pirate-outpost')assert.equal(t.number,null);
 for(const [id,site] of Object.entries(v.discovery.sites))assert.equal(v.tiles.find(t=>t.id===id).resource,site.kind);
 assert.ok(!v.discoveryGeometry.pirateOutposts.some(t=>v.tiles.find(x=>x.id===t.tile)?.resource==='unknown'));
 assert.ok(v.players.every(p=>Number.isFinite(p.points)&&Number.isFinite(p.inventory.rover)&&Number.isFinite(p.inventory.depot)&&Number.isFinite(p.inventory.colonist)&&Number.isFinite(p.inventory.crew)&&Object.values(p.missionVP).every(Number.isFinite)));
}
function send(s,a,draw=seeded(40)){assert.ok(a,'expected legal action');return step(s,{version:6,actor:s.active,id:'spectator-'+s.revision,revision:s.revision,action:a},draw);}
function find(s,type,match=()=>true){return legal(s,s.active).find(a=>a.type===type&&match(a));}
for(const spec of discoveryScenarios)for(const seats of [3,4,5,6])test(`actual Discovery spectator opening ${spec.id} / ${seats}`,()=>{
 const rng=seeded(271);let s=newState(spec.id,seats,39);const v0=projectSpectator(s);audit(v0);
 assert.equal(v0.geometry.tiles.length,s.tiles.length);
 assert.equal(Object.keys(v0.discoveryGeometry.regions).length,s.tiles.length);
 assert.equal(v0.discoveryGeometry.missionControl!==null,spec.capabilities.recovery);
 assert.equal(v0.discoveryGeometry.surveySites.length,spec.capabilities.samples?(seats>4?8:6):0);
 // Private fog/mint permutation, unknown site metadata and private hands are
 // not public. Reverse legal private arrays without changing their stocks.
 const alternative=clone(s);for(const x of Object.values(alternative.discovery.privateFog)){x.faces.reverse();x.numbers.reverse();}
 alternative.discovery.mintNumbers.reverse();alternative.players[0].hand.P++;
 if(alternative.scenario.survey)alternative.scenario.survey.hands[0].push(alternative.scenario.survey.pool.pop());
 assert.deepEqual(projectSpectator(alternative),v0);
 const differentSeed=newState(spec.id,seats,77);assert.deepEqual(publicGeometry(differentSeed),v0.geometry,'geometry must not vary by hidden entropy');
 while(s.phase!=='roll'&&s.revision<50){const action=legal(s,s.active)[0],before=json(s);assert.ok(action,s.phase);const next=send(s,action,rng);assert.equal(json(s),before);const pub=projectSpectator(next);audit(pub);assert.equal(pub.revision,next.revision);publicEvents(s,next);s=next;}
 assert.equal(s.phase,'roll');const pub=projectSpectator(s);assert.equal(Object.keys(pub.discovery.depots).length,seats);assert.equal(Object.keys(pub.discovery.rovers).length,seats);assert.ok(Object.values(pub.discovery.rovers).every(r=>Array.isArray(r.cargo)&&r.cargo.length===1&&r.cargo[0].kind==='colonist'));
});
function movementFixture(){const s=newState();s.phase='action';s.active=0;s.turn=5;beginMovement(s,0);return s;}
function reveal(s,resource){
 const g=graph6(s),d=s.discovery,map=map6(s);let source,target,tile;
 for(const e of Object.keys(g.edges))if(openEdge(s,g,e)&&!unknownAt(s,g,e).length){const choice=adjacentEdges(g,e).find(n=>openEdge(s,g,n)&&unknownAt(s,g,n).some(id=>d.privateFog[map.public.regions[id]].faces.some(f=>f.resource===resource)));if(choice){source=e;target=choice;tile=unknownAt(s,g,choice).find(id=>d.privateFog[map.public.regions[id]].faces.some(f=>f.resource===resource));break;}}
 assert.ok(tile,'reachable fog edge');const pool=d.privateFog[map.public.regions[tile]],i=pool.faces.findIndex(x=>x.resource===resource);pool.faces.push(...pool.faces.splice(i,1));
 const r=placeRover(s,0,source);beginMovement(s,0);s=send(s,find(s,'discoverySelectRover',a=>a.rover===r));
 let before=s;s=send(s,find(s,'discoveryMove',a=>a.rover===r&&a.to===target));
 if(s.discovery.pendingReveal){before=s;s=send(s,find(s,'discoveryReveal',a=>a.rover===r&&a.tile===tile));}
 const actual=publicEvents(before,s).find(e=>e.type==='discoveryReveal');assert.deepEqual(actual,{type:'discoveryReveal',actor:0,tile,resource});
 assert.ok(!publicEvents(s,s).some(e=>e.type==='discoveryReveal'));return {s,tile,r,before};
}
test('actual Reveal command, visible cargo/site allowlists and concealed Mint number',()=>{
 let {s,tile,r}=reveal(movementFixture(),'pirate-outpost');const pub=projectSpectator(s);audit(pub);
 assert.equal(s.discovery.sites[tile].kind,'pirate-outpost');assert.ok(Number.isInteger(s.discovery.sites[tile].number));assert.equal(pub.discovery.sites[tile].number,undefined);assert.equal(pub.discoveryGeometry.pirateOutposts.find(t=>t.tile===tile).number,undefined);
 const baseline=json(s),dirty=clone(s),site=dirty.discovery.sites[tile];site.fakeSecret='private-site';site.number=site.number===9?2:9;site.captureOrder=567;
 dirty.discovery.rovers[r].oxygenUsed=true;dirty.discovery.rovers[r].tributePaid=true;dirty.discovery.rovers[r].cargo.push({id:'visible-crew',kind:'crew',fakeSecret:'private-cargo'});
 const hidden=dirty.tiles.find(t=>t.resource==='unknown').id;dirty.discovery.sites[hidden]={kind:'pirate-outpost',region:'north',number:11,crews:[],fakeSecret:'hidden-site'};
 const v=projectSpectator(dirty);audit(v);assert.deepEqual(v.discovery.rovers[r].cargo,[{id:'visible-crew',kind:'crew'}]);assert.equal(v.discovery.sites[hidden],undefined);assert.equal(v.discovery.sites[tile].number,undefined);assert.equal(v.discoveryGeometry.pirateOutposts.length,1);assert.equal(json(s),baseline);
});
test('actual Capture command releases public Mint, hero, contributors and dice, once only',()=>{
 const {s,tile}=reveal(movementFixture(),'pirate-outpost');const d=s.discovery,site=d.sites[tile];site.crews=[{id:'crew-a',owner:0},{id:'crew-b',owner:1},{id:'crew-c',owner:1}];site.captureOrder=d.serial++;
 const expected=site.number,before=clone(s);const next=send(s,find(s,'discoveryEndMovement'),seeded(12));const v=projectSpectator(next),events=publicEvents(before,next);audit(v);
 const event=events.find(e=>e.type==='discoveryCapture');assert.ok(event);assert.equal(event.tile,tile);assert.deepEqual(event.participants,[0,1]);assert.ok([0,1].includes(event.hero));assert.ok(event.rolls.length>=2&&event.rolls.every(x=>Object.keys(x).sort().join('|')==='actor|crew|die|total'));
 assert.equal(v.discovery.sites[tile].kind,'mint');assert.equal(v.discovery.sites[tile].number,expected);assert.ok(v.discovery.sites[tile].captured);assert.equal(v.discoveryGeometry.pirateOutposts.find(t=>t.tile===tile).number,expected);
 assert.ok(events.some(e=>e.type==='credits'&&e.actor===0&&e.change===2));assert.ok(v.players[event.hero].missionVP.liberation>0);assert.ok(!publicEvents(next,next).some(e=>e.type==='discoveryCapture'));
 const unchanged={...next,revision:next.revision+1};assert.ok(!publicEvents(next,unchanged).some(e=>e.type==='discoveryCapture'));
});
test('actual Meteorite search and delivery events are public and deduplicated',()=>{
 let {s,tile,r}=reveal(movementFixture(),'meteorite-field');let d=s.discovery;
 s=send(s,find(s,'discoveryFinishRover'));const before=s,die=s.discovery.sites[tile].index;
 s=send(s,find(s,'discoverySearch'),()=>die-1);d=s.discovery;let v=projectSpectator(s);audit(v);assert.deepEqual(publicEvents(before,s).find(e=>e.type==='discoverySearch'),{type:'discoverySearch',actor:0,die,tile});assert.equal(v.discovery.sites[tile].meteorite.kind,'meteorite');
 // Targeted fixture positions an owned active Rover carrying the actual
 // searched meteorite at a legal delivery anchor, then submits normal command.
 const g=graph6(s),vertex=map6(s).public.missionControl.vertices[0],edge=g.incident[vertex].find(e=>openEdge(s,g,e));
 const roverId=placeRover(s,0,edge,[d.sites[tile].meteorite]);d.sites[tile].meteorite=null;beginMovement(s,0);s=send(s,find(s,'discoverySelectRover',a=>a.rover===roverId));
 const prior=s;s=send(s,find(s,'discoveryDeliverCargo',a=>a.rover===roverId));v=projectSpectator(s);audit(v);assert.deepEqual(publicEvents(prior,s).find(e=>e.type==='discoveryDelivery'),{type:'discoveryDelivery',actor:0,mission:'recovery'});assert.equal(v.discovery.rovers[roverId].cargo.length,0);assert.ok(v.players[0].missionVP.recovery>0);assert.ok(!publicEvents(s,{...s,revision:s.revision+1}).some(e=>e.type==='discoveryDelivery'));
});
test('actual Chase result and Habitat founding command project correct public events',()=>{
 let s=movementFixture(),g=graph6(s),map=map6(s),tile=s.tiles.find(t=>t.resource==='open'&&!map.public.pirateExcluded.includes(t.id));assert.ok(tile);const row=g.tiles.find(t=>t.id===tile.id),edge=row.sides.find(e=>openEdge(s,g,e));const r=placeRover(s,0,edge);s.discovery.pirate={owner:1,hex:tile.id};beginMovement(s,0);s=send(s,find(s,'discoverySelectRover',a=>a.rover===r));let before=s;s=send(s,find(s,'discoveryChasePirate'),()=>0);assert.deepEqual(publicEvents(before,s).find(e=>e.type==='discoveryChase'),{type:'discoveryChase',actor:0,rover:r,die:1,success:false});audit(projectSpectator(s));
 const n=newState('new-horizons');const ng=graph6(n),fog=n.tiles.find(t=>t.resource==='unknown');fog.resource='P';fog.number=3;
 const land=ng.tiles.find(t=>t.id===fog.id),vertex=land.corners.find(v=>ng.vertices[v].tiles.every(id=>n.tiles.find(t=>t.id===id).resource!=='unknown')&&ng.incident[v].some(e=>openEdge(n,ng,e)));assert.ok(vertex);
 const e=ng.incident[vertex].find(i=>openEdge(n,ng,i));n.phase='action';n.active=0;n.turn=4;const id=placeRover(n,0,e,[cargoToken(n.discovery,'colonist')]);beginMovement(n,0);s=send(n,find(n,'discoverySelectRover',a=>a.rover===id));before=s;s=send(s,find(s,'discoveryFound',a=>a.vertex===vertex));const events=publicEvents(before,s),v=projectSpectator(s);audit(v);assert.deepEqual(events.find(e=>e.type==='discoveryFound'),{type:'discoveryFound',actor:0,vertex});assert.equal(events.filter(e=>e.type==='structure'&&e.vertex===vertex).length,0);assert.equal(v.buildings[vertex].kind,'habitat');assert.equal(v.discovery.rovers[id],undefined);
});
test('Survey continuation exposes actor and kind, not card identity or phase payload',()=>{
 const s=newState('survey-expedition');s.active=0;s.phase='prosperity';s.turn=5;
 s.prosperityFlow=beginPhases(s.prosperityFlow,s.config.seats,0,s.turn,'production',[{actor:1,kind:'survey-replace',payload:{fakeSecret:'hidden-card'}}]);
 const v=projectSpectator(s);audit(v);assert.deepEqual(v.prosperityPhase,{actor:1,kind:'survey-replace'});assert.equal(v.survey.mySamples,undefined);assert.ok(!json(v).includes('hidden-card'));
});

test('sole-contributor capture publishes automatic hero with no fabricated dice',()=>{
 const {s,tile}=reveal(movementFixture(),'pirate-outpost');const d=s.discovery,site=d.sites[tile];
 site.crews=[{id:'solo-a',owner:0},{id:'solo-b',owner:0},{id:'solo-c',owner:0}];site.captureOrder=d.serial++;
 const next=step(s,{version:6,id:'sole-capture',actor:s.active,revision:s.revision,action:{type:'discoveryEndMovement'}},()=>{throw Error('Sole contributor must not roll');});
 const event=publicEvents(s,next).find(e=>e.type==='discoveryCapture');
 assert.equal(event.hero,0);assert.deepEqual(event.participants,[0]);assert.deepEqual(event.rolls,[]);
 assert.equal(next.discovery.sites[tile].kind,'mint');
});
