// Pinned geometry and production rules for Prosperity v5.
// Resource abbreviations and original integer lattice use Colony's established keys.
import {compileBoard} from './profiles.js';
import {compileSlots,smallRows,largeRows} from './board.js';
import {boardFor,shuffle,types} from './rules/world.js';
import {prosperitySpec,RULES5,freeze} from './prosperity-profiles.js';
import {atlas} from './atlas.js';
const freightRows=[4,5,6,7,6,5,4];
const stream=seed=>n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n);
const centerRows=(rows)=>rows.flatMap((n,r)=>Array.from({length:n},(_,c)=>({slot:[2*c-n+1,r],row:r,col:c,resource:null,number:null,region:'home'})));
const fill=(xs,rs,draw)=>{const bag=shuffle(rs,draw);if(xs.length!==bag.length)throw Error('Prosperity terrain mismatch '+xs.length+'/'+bag.length);for(const c of xs)c.resource=bag.pop();};
const expand=(counts)=>Object.entries(counts).flatMap(([k,n])=>Array(n).fill(k));
const rollable=c=>types.includes(c.resource);
const parse=(rows)=>rows.split(' / ').flatMap((line,r)=>{let row=line.split(' ');return row.map((v,c)=>({slot:[2*c-row.length+1,r],row:r,col:c,resource:({'.':'open','D':'barren','G':'barren','I':'barren','J':'barren','K':'barren','H':'barren'})[v[0]]??v[0],number:Number(v.slice(1))||null,facility:({I:'mine',J:'foundry',K:'assembly',H:'logistics'})[v[0]],region:'home'}));});
const counts=(xs)=>xs.reduce((b,k)=>(b[k]=(b[k]??0)+1,b),{});
const baseTerrain=(seats)=>[...boardFor(seats).terrain].map(k=>k==='B'?'barren':k);
function remove(pool,types){for(const k of types){const i=pool.indexOf(k);if(i<0)throw Error('Invalid terrain inventory '+k);pool.splice(i,1);}return pool}
function selectInner(cells,large,n,draw,g){
 const coast=new Set([...g.edges.values()].filter(e=>e.tiles.length===1).flatMap(e=>e.tiles));
 return shuffle(cells.filter(c=>!coast.has(c.id)),draw).slice(0,n);
}
const red=n=>n===6||n===8;
function dealNumbers(cells,list,draw,raw){
 const free=cells.filter(c=>rollable(c)&&c.number===null);
 if(free.length!==list.length)throw Error('Prosperity number inventory mismatch '+free.length+'/'+list.length);
 const byId=Object.fromEntries(cells.map(c=>[c.id,c]));
 const nbs=(c)=>raw.tiles[cells.indexOf(c)].sides.flatMap(e=>raw.edges.get(e).tiles).filter(id=>id!==c.id);
 const deck=list.toSorted((a,b)=>Number(red(b))-Number(red(a)));
 for(let attempt=0;attempt<256;attempt++){
   const rest=shuffle(free,draw);free.forEach(c=>c.number=null);
   for(const n of deck){const i=rest.findIndex(c=>!red(n)||nbs(c).every(id=>!red(byId[id].number)));if(i<0)break;rest.splice(i,1)[0].number=n;}
   if(!rest.length)return;
 }
 throw Error('No number assignment');
}
function setCell(cells,r,c,resource,extra={}){const match=cells.find(x=>x.row===r&&x.col===c);if(!match)throw Error('Unknown map cell');Object.assign(match,{resource,...extra});return match;}
function graphIds(cells){const raw=compileSlots(cells.map(c=>c.slot));raw.tiles.forEach((t,i)=>{cells[i].id=t.id});return raw;}
const smallInvasion=[['3','8','D'],['9','4','5','10'],['12','6','10','8','11'],['4','9','3','5'],['K','6','2']];
const largeInvasion=[['12','9','3'],['4','5','10','8'],['5','11','6','3','D'],['K','8','10','4','6','K'],['D','3','8','11','9'],['6','4','9','10'],['2','5','11']];
const largeFreight='I 6 10 J / 4 D 3 12 8 / 3 5 10 5 9 11 / J 8 12 K 2 6 I / 11 9 4 9 5 3 / 6 2 11 D 4 / I 10 8 J';
const badlands3='P4 D . W8 / I D P4 . O12 / F6 D M5 O6 . W5 / . W3 P10 J . / P11 M6 F2 M9 . F9 / K F9 P8 . . / O8 O4 . W5';
const badlands4='P10 D P5 . W9 / I D M3 O6 . F4 / F8 D W8 F10 P4 . M2 / . P10 M11 J . . / M12 M6 F5 P8 . P5 O3 / K O11 W4 . . . / . P9 . W6 F12';
const territorial3='. . F4 O3 / W4 P9 . F9 M5 / O6 W10 . . M11 P8 / . . H . . / F11 W8 . . M10 M6 / P5 O9 . W2 F5 / O12 P3 . .';
const territorial4='O8 . P9 M3 / M10 . W3 F12 O5 / F5 P3 . . M10 P6 / . . H . . / M4 O9 . . P9 O11 / F6 W4 M2 . W8 / O10 F11 . F4';
function parseNumericFreight(rows){return rows.split(' / ').flatMap((line,r)=>{let row=line.split(' ');return row.map((v,c)=>{const facility=({I:'mine',J:'foundry',K:'assembly'})[v];return {slot:[2*c-row.length+1,r],row:r,col:c,resource:facility||v==='D'?'barren':null,number:facility||v==='D'?null:Number(v),facility,region:'home'};});});}
function assignRegions(cells,raw,spec){
 if(!spec.capabilities.rovers)return;
 const byId=Object.fromEntries(cells.map(c=>[c.id,c]));let n=0,regions=[];
 const isBarrier=c=>spec.source==='badlands'&&c.resource==='barren'&&!c.facility;
 for(const c of cells)c.region=c.resource==='open'?'.':isBarrier(c)?'X':c.facility==='logistics'?'.':null;
 for(const c of cells){if(c.region!==null)continue;const region='r'+n++;let q=[c];c.region=region;
  for(let i=0;i<q.length;i++){const a=q[i],t=raw.tiles[cells.indexOf(a)];
    for(const e of t.sides)for(const id of raw.edges.get(e).tiles){const b=byId[id];if(b.region===null){b.region=region;q.push(b);}}}
  regions.push(q);
 }
 if(spec.source==='badlands'){const largest=regions.toSorted((a,b)=>b.length-a.length)[0];for(const c of largest)c.region='home';}
}
function makeFrontier(spec,seats,draw){
 let cells;
 if(seats<=4)cells=parse(spec.source==='badlands'?(seats===3?badlands3:badlands4):(seats===3?territorial3:territorial4));
 else{
  cells=parse(atlas[spec.source==='badlands'?'E7':'E5'][0]);
  if(spec.source==='territories'){
    // Colony large crossover: central Open corridor accepts two dedicated hubs.
    let homes=cells.filter(c=>c.row===3&&c.resource==='open');
    for(const c of [homes[Math.floor(homes.length/3)],homes[Math.floor(homes.length*2/3)]])Object.assign(c,{resource:'barren',facility:'logistics'});
  }else{
    // Colony large crossover: choose three former supply hubs/three accessible
    // perimeter productive cells; preserve the central main territory's food/ore.
    const existing=cells.filter(c=>c.resource==='barren'&&c.number!==null);
    let picks=[...existing];
    const extras=cells.filter(c=>[0,2,4,6].includes(c.row)&&rollable(c));
    for(const c of extras)if(picks.length<7 && !picks.includes(c)&&picks.every(p=>p.row!==c.row||Math.abs(p.col-c.col)>1))picks.push(c);
    if(picks.length<7)picks.push(...extras.filter(c=>!picks.includes(c)).slice(0,7-picks.length));
    picks.slice(0,7).forEach((c,i)=>Object.assign(c,{resource:'barren',number:null,facility:['mine','foundry','assembly','mine','foundry','mine','foundry'][i]}));
  }
 }
 let raw=graphIds(cells);assignRegions(cells,raw,spec);return {cells,raw};
}
function makeLand(spec,seats,draw){
 const large=seats>4;
 let cells=spec.family==='freight'&&large?parseNumericFreight(largeFreight):centerRows(large?largeRows:smallRows);
 let raw=graphIds(cells),pool=baseTerrain(seats),paths=[],basins=[],hubs=[],posts=[],extraRolls={};
 if(spec.family==='survey'){
  const sites=selectInner(cells,large,large?2:1,draw,raw);
  sites.forEach((c,i)=>{c.resource='barren';c.facility='survey-basin';basins.push({id:c.id,numbers:RULES5.survey.basinNumbers[i]});});
  remove(pool,Array(large?2:1).fill('barren'));
 }else if(spec.family==='canyon'){
  const chains=large?[[[2,1,'W'],[1,1,'M'],[0,1,'barren']],[[3,1,'W'],[4,1,'M'],[5,1,'O'],[6,1,'barren']],[[3,3,'W'],[3,4,'O'],[3,5,'O']]]:
    [[[1,0,'W'],[2,1,'M'],[3,1,'O'],[4,1,'barren']],[[1,2,'W'],[2,3,'M'],[3,3,'barren']]];
  for(const chain of chains)paths.push(chain.map(([r,c,k])=>setCell(cells,r,c,k).id));
  remove(pool,large?['M','M','O','O','O','W','W','W','barren','barren']:['M','M','O','O','W','W','barren']);
 }else if(spec.family==='carriers'){
  for(const [r,c] of large?[[2,1],[4,3]]:[[2,2]]){const t=setCell(cells,r,c,'barren',{facility:'logistics'});hubs.push(t.id);}
  remove(pool,Array(hubs.length).fill('barren'));
 }else if(spec.family==='invasion'){
  const map=large?largeInvasion:smallInvasion;
  for(const c of cells){const v=map[c.row][c.col];if(v==='D')c.resource='barren';else if(v==='K'){c.resource='barren';c.facility='guardian-post';posts.push(c.id);}else c.number=Number(v);}
  const coast=new Set([...raw.edges.values()].filter(e=>e.tiles.length===1).flatMap(e=>e.tiles));
  fill(cells.filter(c=>c.resource===null&&coast.has(c.id)),expand(large?{M:3,P:3,O:2,F:2,W:2}:{M:2,P:2,O:3,F:2,W:1}),draw);
  fill(cells.filter(c=>c.resource===null),expand(large?{M:2,P:2,O:3,F:4,W:3}:{M:1,P:1,O:1,F:2,W:2}),draw);
  pool=[];
 }else if(spec.family==='freight'){
  if(!large){
    setCell(cells,0,2,'barren',{facility:'mine'});setCell(cells,2,0,'barren',{facility:'assembly'});setCell(cells,4,2,'barren',{facility:'foundry'});
    remove(pool,[spec.capabilities.progress?'P':'F','O','barren']);
  }else{
    // 37-hex extension adds seven neutral facility tiles to ordinary 30-hex stock.
    // The two original barren tiles and all 28 productive tiles remain.
    remove(pool,['barren','barren']);
  }
 }
 if(cells.some(c=>c.resource===null))fill(cells.filter(c=>c.resource===null),pool,draw);
 if(cells.some(c=>rollable(c)&&c.number===null)){
  let list=[...boardFor(seats).letters];
  if(spec.family==='canyon'&&!large)remove(list,[2]);
  if(spec.family==='freight'&&!large)remove(list,[2,12]);
  dealNumbers(cells,list,draw,raw);
 }
 if(spec.family==='canyon'&&!large){const c=cells.find(c=>c.number===12);extraRolls[c.id]=[2];}
 return {cells,raw,paths,basins,hubs,posts,extraRolls};
}
function stationPlan(raw,cells,draw,large){
 const byId=Object.fromEntries(cells.map(c=>[c.id,c])), edges=[...raw.edges.values()];
 const eligible=edges.filter(e=>e.tiles.filter(id=>byId[id].resource!=='open').length===1);
 const required=large?11:9;
 // Match a representative distinct coastal edge per equally spaced perimeter
 // region. A deterministic shuffled greedy pass avoids sharing station vertices.
 const ports=shuffle([...types,...(large?['O']:[]),...Array(large?5:4).fill('any')],draw);
 let chosen, best;
 for(let attempt=0;attempt<128;attempt++){
  const visited=new Set(), result=[];
  for(const e of shuffle(eligible,draw)){if(e.ends.some(v=>visited.has(v)))continue;result.push(e);e.ends.forEach(v=>visited.add(v));if(result.length===required)break;}
  if(!best||result.length>best.length)best=result;
  if(result.length===required){chosen=result;break;}
 }
 if(!chosen)throw Error('Insufficient coastal station positions '+best?.length);
 return chosen.map((e,i)=>({edge:e.id,resource:ports[i]}));
}
function surveyPlan(raw,station,large,draw){
 const used=new Set(station.map(s=>s.edge)), perimeter=raw.perimeter.map(e=>raw.edges.get(e)), count=large?8:6;
 const candidates=perimeter.map((e,i)=>[e,perimeter[(i+1)%perimeter.length]]).filter(([a,b])=>!used.has(a.id)&&!used.has(b.id)&&a.ends.some(v=>b.ends.includes(v)));
 let choices=[];
 for(let trial=0;trial<128;trial++){
   const occupied=new Set(used);choices=[];
   for(const [a,b] of shuffle(candidates,draw)){if(occupied.has(a.id)||occupied.has(b.id))continue;occupied.add(a.id);occupied.add(b.id);choices.push([a,b]);if(choices.length===count)break;}
   if(choices.length===count)break;
 }
 // The randomized trading stations may leave shorter gaps; select distinct
 // accessible coastal wedges, even adjacent to a station, if required.
 if(choices.length<count){
   const occupied=new Set(choices.flatMap(x=>x.map(e=>e.id)));
   for(let i=0;i<perimeter.length&&choices.length<count;i++){
     const a=perimeter[i],b=perimeter[(i+1)%perimeter.length];
     if(occupied.has(a.id)||occupied.has(b.id)||!a.ends.some(v=>b.ends.includes(v)))continue;
     choices.push([a,b]);occupied.add(a.id);occupied.add(b.id);
   }
 }
 if(choices.length!==count)throw Error('Insufficient Survey Sites');
 const numbers=shuffle([...RULES5.survey.siteNumbers,...(large?RULES5.survey.extensionNumbers:[])],draw);
 return choices.map(([a,b],i)=>({id:'survey-'+i,edges:[a.id,b.id],vertices:[...new Set([...a.ends,...b.ends])],number:numbers[i]}));
}
function facilityDetails(cells,raw){
 const details={};
 for(const c of cells.filter(c=>['mine','foundry','assembly'].includes(c.facility))){
   const t=raw.tiles[cells.indexOf(c)], adjacent=t.corners.filter(v=>raw.vertices.get(v).tiles.some(id=>cells.find(x=>x.id===id)?.resource!=='open'&&id!==c.id));
   // Official coastal facility has four legal interior paths; extensions
   // provide six when the facility does not have a three-vertex blocked rim.
   const coastal=t.sides.filter(e=>raw.edges.get(e).tiles.length===1||raw.edges.get(e).tiles.every(id=>id===t.id||cells.find(x=>x.id===id)?.resource==='open'));
   const rim=new Set(coastal.flatMap(e=>raw.edges.get(e).ends));
   const allowed=t.corners.filter(v=>!rim.has(v)||adjacent.includes(v));
   const spokes=allowed.length>=4?allowed:t.corners;
   details[c.id]={type:c.facility,center:'v'+t.x+','+t.y,spokes};
 }
 return details;
}
const cache=new Map();
export function prosperityMap(config,seed){
 const spec=prosperitySpec(config);if(!spec||!Number.isInteger(seed)||seed<0||seed>=2**32||!spec.seats.includes(config.seats))throw Error('Invalid Prosperity map');
 const key=[spec.id,config.seats,seed].join('|');if(cache.has(key))return cache.get(key);
 const seats=config.seats,large=seats>4,draw=stream(seed),d=spec.capabilities.rovers?makeFrontier(spec,seats,draw):makeLand(spec,seats,draw);
 const {cells,raw}=d;const station=stationPlan(raw,cells,draw,large);
 const markers=station.map((v,i)=>({id:'station-'+i,type:'station',target:'edge',at:v.edge,rate:v.resource==='any'?3:2,resource:v.resource}));
 const facilities=facilityDetails(cells,raw);
 const surveySites=spec.capabilities.samples?surveyPlan(raw,station,large,draw):[];
 const adjacentEdges=(path)=>path.slice(1).map((id,i)=>raw.tiles.find(t=>t.id===path[i]).sides.find(e=>raw.edges.get(e).tiles.includes(id)));
 const canyonPaths=d.paths??[],bridgeSites=canyonPaths.flatMap(adjacentEdges);
 // The large horizontal Canyon reaches the map boundary; its final edge is a crossing too.
 if(spec.capabilities.canyons&&large){const end=raw.tiles.find(t=>t.id===canyonPaths[2].at(-1));bridgeSites.push(end.sides[1]);}
 if(bridgeSites.some(e=>!e))throw Error('Invalid Canyon path');
 const logisticsHubs=cells.filter(c=>c.facility==='logistics').map(c=>c.id);
 const guardianPosts=d.posts??[];
 const origins=logisticsHubs.flatMap(id=>{const tile=raw.tiles.find(t=>t.id===id);return [0,2,4].flatMap(corner=>{
   const v=tile.corners[corner],edge=[...raw.edges.values()].find(e=>e.ends.includes(v)&&!e.tiles.includes(id));return edge?[{edge:edge.id,from:v,to:edge.ends.find(w=>w!==v),hub:id}]:[];
 });});
 const coastalIds=cells.filter(c=>rollable(c)&&raw.tiles[cells.indexOf(c)].sides.some(e=>raw.edges.get(e).tiles.length===1)).map(c=>c.id);
 const invasions=spec.capabilities.invasion?coastalIds:[];
 const blockedVertices=Object.entries(facilities).flatMap(([id,f])=>raw.tiles.find(t=>t.id===id).corners.filter(v=>!f.spokes.includes(v)));
 // Feature markers are public static geometry; no hidden token/cargo draw is here.
 const add=(type,target,at,extra={})=>markers.push({id:type+'-'+markers.length,type,target,at,...extra});
 for(const c of cells.filter(x=>x.facility))add(c.facility,'tile',c.id);
 for(const e of bridgeSites)add('bridge-site','edge',e);
 const kind=c=>rollable(c)?'land':c.resource==='open'?'open':'barren';
 const starts=spec.source==='badlands'?['home']:[...new Set(cells.filter(c=>rollable(c)).map(c=>c.region))];
 let graph=compileBoard({cells:cells.map(c=>({slot:c.slot,region:c.region,kind:kind(c)})),markers,starts,exclude:blockedVertices});
 if(Object.keys(facilities).length){
   const vertices={...graph.vertices},edges={...graph.edges},incident=Object.fromEntries(Object.entries(graph.incident).map(([k,v])=>[k,[...v]]));
   for(const [id,f] of Object.entries(facilities)){
     const t=graph.tiles.find(x=>x.id===id);
     if(vertices[f.center])throw Error('Facility center collision');
     vertices[f.center]={id:f.center,x:t.x,y:t.y,tiles:[id],facilityCenter:true};incident[f.center]=[];
     blockedVertices.push(f.center);
     for(const v of f.spokes){const ends=[v,f.center].sort(),edge='e'+ends.join('/');if(edges[edge])throw Error('Facility spoke collision');
      edges[edge]={id:edge,ends,tiles:[id],spoke:true};incident[v].push(edge);incident[f.center].push(edge);}
   }
   graph={...graph,vertices,edges,incident};
 }
 const landThreat=spec.capabilities.landPirate&&spec.family==='canyon'?cells.find(c=>c.resource==='barren')?.id:null;
 const obstructionCandidates=Object.values(graph.edges).filter(e=>!e.spoke&&e.tiles.length===2&&e.tiles.every(id=>cells.find(c=>c.id===id).resource!=='open'));
 const obstacles=spec.capabilities.freight?shuffle(obstructionCandidates,draw).slice(0,3).map(e=>e.id):[];
 const layout=freeze({graph,assignment:cells.map(c=>({id:c.id,resource:c.resource,number:c.number})),stations:station,
   public:{surveySites,surveyBasins:d.basins??[],canyonPaths,bridgeSites,extraRolls:d.extraRolls??{},logisticsHubs,carrierOrigins:origins,guardianPosts,occupationSites:invasions,facilitySites:facilities,blockedVertices},
   starts:{land:landThreat,travel:null},obstacles});
 if(cache.size>=64)cache.delete(cache.keys().next().value);cache.set(key,layout);return layout;
}
