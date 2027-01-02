import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {discoveryMap} from '../src/discovery-maps.js';
import {discoveryScenarios} from '../src/discovery-profiles.js';
const configs=discoveryScenarios.flatMap(({id:scenarioId,capabilities})=>[3,4,5,6].map(seats=>({gameType:'discovery',scenarioId,seats,mode:'variable',rulesetVersion:1,mapRevision:2027,capabilities})));
const total={
 'new-horizons':[50,78], 'pirate-outposts':[57,78], 'meteorite-recovery':[57,87], 'research-partnerships':[64,87], 'grand-discovery':[71,96], 'martian-renaissance':[71,96], 'survey-expedition':[50,78]
};
const fog={
 'new-horizons':[8,11], 'pirate-outposts':[11,14], 'meteorite-recovery':[11,16], 'research-partnerships':[13,16], 'grand-discovery':[16,20], 'martian-renaissance':[16,20], 'survey-expedition':[8,11]
};
const resources=['P','M','O','F','W'];
const configOf=({capabilities,...cfg})=>cfg;
const map=(cfg,seed=0)=>discoveryMap(configOf(cfg),seed);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const count=(list,p)=>list.filter(p).length;
const accessible=(g,allowed)=>{
 const edges=new Set(Object.keys(g.edges).filter(allowed)),seen=new Set(),queue=[edges.values().next().value];
 for(const id of queue){if(seen.has(id))continue;seen.add(id);for(const v of g.edges[id].ends)for(const next of g.incident[v])if(edges.has(next)&&!seen.has(next))queue.push(next);}
 assert.equal(seen.size,edges.size,'known transit and blue frame routes must be connected');
 return new Set([...seen].flatMap(id=>g.edges[id].ends));
};
for(const config of configs)test(`Discovery ${config.scenarioId}/${config.seats} pinned map and inventory invariants`,()=>{
 const n=config.seats>4?1:0,caps=config.capabilities;
 for(const seed of [0,1,42,31337,2**32-1]){
  const m=map(config,seed),g=m.graph,by=Object.fromEntries(m.assignment.map(x=>[x.id,x]));
  assert.equal(g.tiles.length,total[config.scenarioId][n]);
  assert.equal(m.assignment.length,g.tiles.length);
  assert.equal(Object.keys(m.public.regions).length,g.tiles.length);
  assert.equal(g.tiles.filter(t=>t.region==='home').length,n?22:15);
  assert.equal(m.starts.coastalVertices.length,n?18:14);
  assert.ok(m.starts.homeVertices.length>config.seats*2);
  const coastal=new Set(m.starts.coastalVertices);
  assert.equal(coastal.size,m.starts.coastalVertices.length);
  for(const v of coastal){assert.ok(g.vertices[v]);assert.ok(m.starts.homeVertices.includes(v));assert.ok(g.incident[v].some(e=>g.edges[e].tiles.some(id=>['open','mission-control'].includes(by[id].resource))));}
  // A simple maximum-independent subset by row/side provides six viable
  // spaced starting depots even before random resource terrain is assigned.
  const choose=(ids,n)=>{if(!n)return true; if(ids.length<n)return false; const [v,...rest]=ids,adj=new Set(g.incident[v].flatMap(e=>g.edges[e].ends));return choose(rest.filter(w=>!adj.has(w)),n-1)||choose(rest,n);};
  assert.ok(choose([...coastal],config.seats));
  for(const [name,pool] of Object.entries(m.concealed)){
   const concealed=g.tiles.filter(t=>t.region===name);assert.equal(concealed.length,fog[config.scenarioId][n]);
   assert.equal(pool.faces.length-(pool.omit?.count??0),concealed.length);
   assert.equal(pool.numbers.length,n?9:6);
   assert.equal(pool.faces.filter(x=>resources.includes(x.resource)).length,pool.numbers.length);
   for(const t of concealed){assert.equal(t.kind,'unknown');assert.deepEqual(by[t.id],{id:t.id,resource:'unknown',number:null,region:name});}
   const fields=pool.faces.filter(x=>x.resource==='meteorite-field'); assert.deepEqual(fields.map(x=>x.index),caps.recovery?(name==='north'?[1,2,3]:[4,5,6]):[]);
   const stations=pool.faces.filter(x=>x.resource==='research-station');assert.deepEqual(stations.map(x=>x.benefit),caps.innovation?['drive','intelligence','exchange']:[]);
   if(caps.innovation)assert.equal(stations.find(x=>x.benefit==='intelligence').index,name==='north'?5:4);
   const outposts=count(pool.faces,x=>x.resource==='pirate-outpost');
   assert.equal(outposts,caps.liberation?(n?4:config.scenarioId==='meteorite-recovery'&&name==='south'?2:3):0);
   assert.deepEqual(pool.omit,config.scenarioId==='meteorite-recovery'&&!n&&name==='north'?{resource:'meteorite-field',count:1}:null);
  }
  for(const tile of g.tiles){assert.equal(tile.corners.length,6);assert.equal(tile.sides.length,6);for(const v of tile.corners)assert.ok(g.vertices[v].tiles.includes(tile.id));for(const e of tile.sides)assert.ok(g.edges[e].tiles.includes(tile.id));}
  for(const [id,e] of Object.entries(g.edges)){assert.equal(e.ends.length,2);assert.ok(e.tiles.length===1||e.tiles.length===2);for(const v of e.ends)assert.ok(g.incident[v].includes(id));}
  const open=id=>['open','mission-control'].includes(by[id].resource);
  // The face-up transit and navigable outer frame make every fog tile reachable
  // independently of the private terrain permutation. No enclosed fog pocket.
  const reachable=accessible(g,id=>g.edges[id].tiles.length===1||g.edges[id].tiles.some(open));
  for(const t of g.tiles.filter(t=>by[t.id].resource==='unknown'))assert.ok(t.corners.some(v=>reachable.has(v)),`${t.id} uncovered`);
  if(caps.recovery){assert.ok(m.public.missionControl);const {tile,vertices}=m.public.missionControl;assert.equal(by[tile].resource,'mission-control');assert.equal(vertices.length,2);assert.ok(vertices.every(v=>g.vertices[v].tiles.includes(tile)&&reachable.has(v)));assert.ok(m.public.pirateExcluded.includes(tile));}
  else assert.equal(m.public.missionControl,null);
  assert.equal(m.public.surveySites.length,caps.samples?(n?8:6):0);assert.equal(m.public.surveyBasins.length,caps.samples?1:0);
  if(caps.samples){assert.equal(by[m.public.surveyBasins[0].id].resource,'B');assert.equal(by[m.public.surveyBasins[0].id].number,null);for(const site of m.public.surveySites){assert.equal(site.edges.length,2);assert.equal(site.vertices.length,3);assert.ok(site.vertices.every(v=>m.starts.homeVertices.includes(v)));assert.ok(site.edges.every(e=>g.edges[e]));}}
  assert.equal(m.public.pirateFrame!==null,caps.pirate);
  // Public geometry + opening assignment must contain no descriptor or number
  // from a concealed face. The exact same seed reproduces public and pools.
  assert.ok(!JSON.stringify(m.public).includes('pirate-outpost'));
  assert.ok(!JSON.stringify(m.public).includes('meteorite-field'));
  assert.ok(!JSON.stringify(m.public).includes('research-station'));
  assert.ok(!Object.hasOwn(m.graph,'concealed'));
  assert.equal(hash(m),hash(map(config,seed)));
  assert.ok(Object.isFrozen(m)&&Object.isFrozen(m.concealed.north.faces)&&Object.isFrozen(g.tiles));
 }
});
test('Discovery map rejects unsupported profile pins and seeds',()=>{
 const cfg=configOf(configs[0]); for(const invalid of [{seats:2},{seats:7},{mode:'fixed'},{rulesetVersion:2},{mapRevision:2026},{gameType:'base'},{scenarioId:'unsupported'}])assert.throws(()=>discoveryMap({...cfg,...invalid},1));
 for(const invalid of [-1,2**32,0.5,NaN])assert.throws(()=>discoveryMap(cfg,invalid));
});
