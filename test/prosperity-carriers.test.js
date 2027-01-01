import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedV5,step,legal,project} from '../src/rules/engine.js';
import {prosperityMap} from '../src/prosperity-maps.js';
import {carrierEdges,carrierBuildingPoints,carrierWeight} from '../src/rules/prosperity/carriers.js';
import {renderMap,carrierOriginPath} from '../src/map.js';
import {colors} from '../src/art.js';
import {longest} from '../src/rules/world.js';
const make=(seats=3)=>createIsolatedV5({gameType:'prosperity',scenarioId:'trade-routes',seats,mode:'variable',rulesetVersion:1,mapRevision:2026},n=>Math.min(1,n-1));
const cmd=(s,id,a)=>step(s,{version:5,id:'c'+s.revision,actor:id,revision:s.revision,action:a},n=>0);
function prepare(seats=3){const s=make(seats);s.active=0;s.turn=1;s.phase='action';if(seats>4){s.primary=0;s.role='primary';}
 for(const p of s.players){p.hand.O+=3;s.bank.O-=3;p.hand.F+=2;s.bank.F-=2;}
 s.scenario.carriers.collected=true;return s;}
test('all-pass resolves by active placement once; no stale action after placing',()=>{
 let s=prepare();s=cmd(s,0,{type:'end'});
 for(let i=0;i<3;i++)s=cmd(s,i,legal(s,i).find(a=>a.oxygen===0&&a.food===0));
 assert.equal(project(s,null).prosperityPhase.actor,0);const a=legal(s,0)[0];
 assert.equal(a.type,'carrierPlace');s=cmd(s,0,a);
 assert.equal(s.scenario.carriers.pieces.length,1);assert.equal(s.scenario.carriers.supply,21);assert.equal(s.active,1);assert.equal(s.phase,'roll');
 assert.throws(()=>cmd(s,0,a));assert(!carrierEdges(s).some(c=>c.edge===a.edge));
});
test('majority bid uses exact resource debit and paired continuation starts secondary actor action',()=>{
 let s=prepare(6);s=cmd(s,0,{type:'end'});
 for(let i=0;i<6;i++)s=cmd(s,i,legal(s,i).find(a=>a.oxygen===(i===2?3:0)&&a.food===0));
 assert.equal(project(s,null).prosperityPhase.actor,2);
 s=cmd(s,2,legal(s,2)[0]);assert.equal(s.role,'secondary');assert.equal(s.active,3);assert.equal(s.phase,'action');
 assert.equal(s.players[2].hand.O,0);assert.equal(s.scenario.carriers.pieces.length,1);
});
test('non-majority bidders assign all votes and location winner resolves; Carrier weighted route',()=>{
 let s=prepare();s=cmd(s,0,{type:'end'});
 for(let i=0;i<3;i++)s=cmd(s,i,legal(s,i).find(a=>a.oxygen===1&&a.food===0));
 const first=legal(s,0)[0];s=cmd(s,0,first);
 s=cmd(s,1,legal(s,1).find(a=>a.edge===first.edge&&a.from===first.from));
 s=cmd(s,2,legal(s,2).find(a=>a.edge!==first.edge));
 assert.equal(s.phase,'roll');assert.equal(s.scenario.carriers.pieces[0].edge,first.edge);
 let g=prosperityMap(s.config,s.layout).graph;
 s.roads[first.edge]=0;assert.equal(carrierWeight(s,first.edge),2);assert.equal(longest(s,0,g),2);
 const x=carrierEdges(s).find(c=>c.from===s.scenario.carriers.pieces[0].to);
 assert(x);s.scenario.carriers.pieces.push(x);s.buildings[x.from]={kind:'habitat',owner:0};
 assert.equal(carrierBuildingPoints(s,0,g),1);
});

// Every orientation is represented on both board sizes. Chits remain
// centred and upright; road/path geometry is not changed.
test('Carrier art is upright at every edge angle on both board sizes',()=>{
 for(const seats of [3,6]){
  const s=make(seats),v=project(s,0),g=prosperityMap(s.config,s.layout).graph;
  const edges=Object.values(g.edges),angles=new Set(edges.map(e=>{
   const [a,b]=e.ends.map(id=>g.vertices[id]);
   return Math.round((Math.atan2(b.y-a.y,(b.x-a.x)*Math.sqrt(3))*180/Math.PI+180)%180);
  }));
  assert.equal(angles.size,3);
  // Presentation fixture includes all edges, including those not yet legally
  // reachable, to exercise every orientation independent of gameplay.
  v.carriers.pieces=edges.map(e=>({edge:e.id}));
  const map={};renderMap(map,v,colors.slice(0,seats).map((color,id)=>({color,name:'Pilot'+id})), '', '', 0);
  const carriers=[...map.innerHTML.matchAll(/<g class="carrier" data-edge="([^"]+)">(.+?)<\/g>/g)];
  assert.equal(carriers.length,edges.length);
  for(const [,edge,art] of carriers){assert.ok(g.edges[edge]);assert.match(art,/data-art="assets\/prosperity\/carrier\.png"/);assert.doesNotMatch(art,/rotate\(/);}
 }
});

// All standalone and combined Carrier boards use the actual public origin
// edges. Arrows begin after the hub sprite, aim through the matching corner,
// end within the hex, and do not become map targets.
test('Logistics Hub arrows identify exactly three fixed outward origin edges per hub',()=>{
 for(const id of ['trade-routes','territorial-trade'])for(const seats of [3,4,5,6]){
  const s=createIsolatedV5({gameType:'prosperity',scenarioId:id,seats,mode:'variable',rulesetVersion:1,mapRevision:2026},n=>Math.min(1,n-1));
  const v=project(s,0),m=prosperityMap(s.config,s.layout),g=m.graph;
  const map={};renderMap(map,v,colors.slice(0,seats).map((color,id)=>({color,name:'Pilot'+id})), '', '', 0);
  const origins=m.public.carrierOrigins;
  assert.equal(origins.length,3*m.public.logisticsHubs.length);
  const arrows=[...map.innerHTML.matchAll(/<path class="carrier-origin-arrow" data-hub="([^"]+)" data-edge="([^"]+)" data-from="([^"]+)" data-to="([^"]+)" d="([^"]+)"[^>]*>/g)];
  assert.equal(arrows.length,origins.length);
  for(const [markup,hub,edge,from,to,path] of arrows){
   const origin=origins.find(x=>x.hub===hub&&x.edge===edge&&x.from===from&&x.to===to);
   assert.ok(origin);
   assert.match(markup,/pointer-events="none" aria-hidden="true"/);
   assert.ok(!markup.includes('data-id='));
   const h=g.tiles.find(tile=>tile.id===hub),f=g.vertices[from],t=g.vertices[to];
   const world=p=>[p.x*45*Math.sqrt(3),p.y*45];
   const c=world(h),a=world(f),b=world(t);
   assert.equal(path,carrierOriginPath(c,a));
   const n=path.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
   const dx=a[0]-c[0],dy=a[1]-c[1],length=Math.hypot(dx,dy);
   assert.equal(n.length,6,'No shaft, only a single three-point chevron');
   const [lx,ly,tx,ty,rx,ry]=n;
   assert.ok(Math.abs(Math.hypot(tx,ty)-.8*length)<1e-8);
   assert.ok(Math.abs(tx*dy-ty*dx)<1e-8);
   assert.ok(tx*(b[0]-a[0])+ty*(b[1]-a[1])>0);
   assert.ok(Math.min(Math.hypot(lx,ly),Math.hypot(rx,ry))>54&&Math.hypot(tx,ty)<length-6);
   const l=[lx-tx,ly-ty],r=[rx-tx,ry-ty];
   const cosine=(l[0]*r[0]+l[1]*r[1])/Math.hypot(...l)/Math.hypot(...r);
   assert.ok(Math.abs(cosine+.5)<1e-8,'120 degree apex');
   assert.ok(Math.abs(Math.hypot(lx-rx,ly-ry)-2*Math.sqrt(3)*3.5*length/90)<1e-8);
   assert.match(markup,/stroke-width="1.8" opacity=".55"/);
   assert.ok(map.innerHTML.indexOf(markup)<map.innerHTML.indexOf('stroke="#f5c199" stroke-opacity=".75"'));
  }
  for(const hub of m.public.logisticsHubs)assert.equal(arrows.filter(a=>a[1]===hub).length,3);
 }
});
