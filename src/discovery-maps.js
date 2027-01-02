// Discovery v6 map templates, transcribed from the 2025 scenario diagrams.
// The public layout seed controls only face-up setup and Survey Site numbers.
// Unexplored pools are unshuffled descriptors; the authoritative engine deals
// them from its private recorded random tape, never from the public seed.
import {compileBoard} from './profiles.js';
import {compileSlots} from './board.js';
import {discoverySpec} from './discovery-profiles.js';
import {RULES5,freeze} from './prosperity-profiles.js';

const stream=seed=>n=>Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n);
const shuffle=(items,draw)=>{const xs=items.slice();for(let i=xs.length-1;i>0;i--){const j=draw(i+1);[xs[i],xs[j]]=[xs[j],xs[i]];}return xs;};
const range=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const terrainCounts=counts=>Object.entries(counts).flatMap(([resource,n])=>Array.from({length:n},()=>({resource})));
const special=(resource,n,extra={})=>Array.from({length:n},()=>({resource,site:resource,...extra}));
const fieldFaces=north=>range(north?1:4,north?3:6).map(index=>({resource:'meteorite-field',site:'meteorite-field',index}));
const stationFaces=north=>['drive','intelligence','exchange'].map(benefit=>({resource:'research-station',site:'research-station',benefit,...(benefit==='intelligence'?{index:north?5:4}:{})}));
const baseRowsSmall=[[11,9],[3,8],[4,10],[6,12,8],[10,4],[11,6],[3,5]];
const baseRowsLarge=[[2,9],[11,8],[4,10],[10,3,8],[6,5,4,5],[3,10,6],[8,4],[11,6],[12,9]];
// Land Ho! teaching terrain as pictured in Book 2 p4 (including the left 6 tile).
const teachingSmall=[['W','P'],['F','O'],['M','O'],['M','W','P'],['F','O'],['P','M'],['W','P']];
// Row starts alternate with lattice parity, including the built-in left land
// tile. The frame's protruding right-center sea is not a placeable tile.
const shapes={
  'new-horizons':{small:{top:6,north:[[4,5],[4,5,6],[4,6,7]]},large:{top:7,north:[[4,6],[4,5,6],[4,5,6,7],[5,7]]}},
  'pirate-outposts':{small:{top:7,north:[[4,5,6],[4,5,6,7],[4,5,7,8]]},large:{top:7,north:[[4,6],[4,5,6,7],[4,5,6,7,8],[5,7,9]]}},
  'meteorite-recovery':{small:{top:7,north:[[4,5,6],[4,5,6,7],[4,5,7,8]]},large:{top:8,north:[[4,6,7],[4,5,6,7,8],[4,5,6,9],[5,7,8,10]]}},
  'research-partnerships':{small:{top:8,north:[[4,5,6,7],[4,5,6,7,8],[4,5,7,9]]},large:{top:8,north:[[4,6,7],[4,5,6,7,8],[4,5,6,9],[5,7,8,10]]}},
  'grand-discovery':{small:{top:9,north:[[4,5,6,7,8],[4,5,6,7,8,9],[4,5,7,9,10]]},large:{top:9,north:[[4,6,8],[4,5,6,7,8,9],[4,5,6,7,8,9,10],[5,7,9,11]]}},
};
const sourceShape=id=>id==='survey-expedition'?'new-horizons':id==='martian-renaissance'?'grand-discovery':id;
const normalKeys=['P','M','O','F','W'];
const homePool=(large,progress,samples)=>{
 const counts=large?{M:3,P:5,O:5,F:3,W:5}:{M:2,P:4,O:3,F:2,W:3};
 // C&K crossover swaps one retained forest for one retained field, so
 // the removed two fields in the ordinary pool become one field/forest.
 if(progress){counts.P--;counts.F++;}
 if(samples)counts.W--;
 return terrainCounts(counts).map(t=>t.resource);
};
function hiddenPools(id,large){
 const shape=sourceShape(id),pirate=['pirate-outposts','meteorite-recovery','grand-discovery'].includes(shape),fields=['meteorite-recovery','research-partnerships','grand-discovery'].includes(shape),stations=['research-partnerships','grand-discovery'].includes(shape);
 const region=north=>{
  const land=north?{M:1,P:large?2:1,O:1,F:large?2:1,W:large?3:2}:{M:large?2:1,P:1,O:large?2:1,F:2,W:large?2:1};
  const sea=shape==='new-horizons'?2:shape==='pirate-outposts'?(large?1:2):shape==='meteorite-recovery'?0:shape==='research-partnerships'?1:1;
  const faces=[...terrainCounts(land),...terrainCounts({open:sea}),...(pirate?special('pirate-outpost',large?4:3):[]),...(fields?fieldFaces(north):[]),...(stations?stationFaces(north):[])];
  // In the small Fish scenario two of the three north search tiles are drawn.
  // Omission must use authoritative entropy, not this deterministic public map.
  const omit=shape==='meteorite-recovery'&&!large&&north?{resource:'meteorite-field',count:1}:null;
  // Mission Guide p14 also uses two southern gold fields (one omitted).
  const mintOmit=shape==='meteorite-recovery'&&!large&&!north;
  if(mintOmit)faces.splice(faces.findIndex(f=>f.resource==='pirate-outpost'),1);
  const numbers=north?[3,4,5,6,9,10]:[4,5,8,9,10,11];
  if(large)numbers.push(...(north?[2,5,9]:[3,4,10]));
  return {faces,numbers,omit};
 };
 return {north:region(true),south:region(false)};
}
function makeCells(id,large,seed,caps){
 const base=large?baseRowsLarge:baseRowsSmall,mid=(base.length-1)/2,shape=shapes[sourceShape(id)][large?'large':'small'],draw=stream(seed),cells=[];
 const home=shuffle(homePool(large,caps.progress,caps.samples),draw);
 // The optional Survey Basin uses the printed center #12 for small boards;
 // the extension's central #4 replaces it without touching the fixed #6 or
 // marked coastal vertex. It remains buildable non-producing land.
 const basinCell=caps.samples?(large?[4,2]:[3,1]):null;
 const teaching=id==='new-horizons'&&!large;
 let basin=null;
 for(let r=0;r<base.length;r++){
  const depth=Math.min(r,base.length-1-r),width=shape.top+depth-(r===mid?1:0);
  const cols=r<mid?shape.north[r]:r>mid?shape.north[base.length-1-r]:[];
  for(let c=0;c<width;c++){
   let resource,number=null,region='transit';
   if(c<base[r].length){
    region='home';number=base[r][c];
    if(basinCell&&r===basinCell[0]&&c===basinCell[1]){resource='B';number=null;basin=[-depth+2*c,r];}
    else resource=teaching?teachingSmall[r][c]:r===mid&&c===0?'O':home.pop();
   }else if(cols.includes(c)){region=r<mid?'north':'south';resource='unknown';}
   else resource=c===base[r].length&&r===mid&&caps.recovery?'mission-control':'open';
   cells.push({r,c,slot:[-depth+2*c,r],resource,number,region});
  }
 }
 if(!teaching&&home.length)throw Error('Discovery home terrain inventory mismatch');
 return {cells,basin,draw};
}
const resourceKind=k=>normalKeys.includes(k)?'land':k==='B'?'barren':k==='unknown'?'unknown':'open';
const cache=new Map();
export function discoveryMap(config,seed){
 const spec=discoverySpec(config);
 if(!spec||!spec.seats.includes(config.seats)||config.mode!=='variable'||config.rulesetVersion!==1||config.mapRevision!==2027||!Number.isInteger(seed)||seed<0||seed>=2**32)throw Error('Invalid Discovery map');
 const key=[spec.id,config.seats,config.mapRevision,seed].join('|');if(cache.has(key))return cache.get(key);
 const large=config.seats>4,caps=spec.capabilities,{cells,basin,draw}=makeCells(spec.id,large,seed,caps);
 const raw=compileSlots(cells.map(c=>c.slot));cells.forEach((c,i)=>{c.id=raw.tiles[i].id;});
 let graph=compileBoard({cells:cells.map(c=>({slot:c.slot,region:c.region,kind:resourceKind(c.resource)})),starts:['home']});
 const byId=Object.fromEntries(cells.map(c=>[c.id,c])),byTile=Object.fromEntries(graph.tiles.map(t=>[t.id,t]));
 const homeCells=cells.filter(c=>c.region==='home');
 const homeGraph=compileSlots(homeCells.map(c=>c.slot));
 const homeVertices=[...homeGraph.vertices.keys()].filter(v=>graph.vertices[v]&&graph.vertices[v].tiles.every(id=>byId[id].region!=='north'&&byId[id].region!=='south'));
 // Official marked Depot anchors are the two eastern corners on the final
 // home tile of each row. All are touched by a known Open edge.
 const coastalVertices=[...new Set(homeCells.filter(c=>c.c===(large?baseRowsLarge:baseRowsSmall)[c.r].length-1).flatMap(c=>[1,2].map(i=>byTile[c.id].corners[i])))].filter(v=>homeVertices.includes(v));
 const council=cells.find(c=>c.resource==='mission-control');
 const missionControl=council?{tile:council.id,vertices:[0,3].map(i=>byTile[council.id].corners[i])}:null;
 const regions=Object.fromEntries(cells.map(c=>[c.id,c.region]));
 // Pirates cannot occupy the Council, sea bordering the starting island or
 // the frame; orientation and these exclusions are all public regardless of seed.
 const pirateExcluded=cells.filter(c=>c.resource==='mission-control'||c.resource==='open'&&byTile[c.id].neighbors.some(n=>regions[n]==='home')).map(c=>c.id);
 let surveySites=[],surveyBasins=[];
 if(caps.samples){
  const sites=large?[[1,-1],[-2,0],[-4,2],[-5,3],[-5,5],[-4,6],[-2,8],[1,9]]:[[1,-1],[-2,0],[-4,2],[-4,4],[-2,6],[1,7]];
  const siteNumbers=shuffle([...RULES5.survey.siteNumbers,...(large?RULES5.survey.extensionNumbers:[])],draw);
  surveySites=sites.map((slot,i)=>{const tile=compileSlots([slot]).tiles[0];const edges=tile.sides.filter(e=>homeGraph.edges.has(e)),vertices=tile.corners.filter(v=>homeGraph.vertices.has(v));
   if(edges.length!==2||vertices.length!==3||edges.some(e=>!graph.edges[e]))throw Error('Invalid Discovery Survey Site');
   return {id:'survey-'+i,center:[tile.x,tile.y],edges,vertices,number:siteNumbers[i]};});
  const cell=cells.find(c=>c.slot.join(',')===basin?.join(','));if(!cell)throw Error('Discovery Survey Basin missing');
  surveyBasins=[{id:cell.id,numbers:RULES5.survey.basinNumbers[0]}];
 }
 const concealed=hiddenPools(spec.id,large);
 for(const [name,pool] of Object.entries(concealed)){
  const slotCount=cells.filter(c=>c.region===name).length;
  if(slotCount!==pool.faces.length-(pool.omit?.count??0)||pool.numbers.length!==pool.faces.filter(f=>normalKeys.includes(f.resource)).length)throw Error('Discovery concealed inventory mismatch '+spec.id+'/'+config.seats+'/'+name+' '+slotCount+'/'+pool.faces.length);
 }
 if(coastalVertices.length!==(large?18:14)||coastalVertices.some(v=>!graph.incident[v].some(e=>graph.edges[e].tiles.some(id=>['open','mission-control'].includes(byId[id].resource)))))throw Error('Invalid Discovery coastal setup');
 const pirateFrame=caps.pirate?[graph.bounds.x[1]+2,graph.bounds.y[1]+2]:null;
 const layout=freeze({graph,assignment:cells.map(({id,resource,number,region})=>({id,resource,number,region})),concealed,
  public:{missionControl,surveySites,surveyBasins,regions,pirateFrame,pirateExcluded},starts:{homeVertices,coastalVertices,deliveryVertices:missionControl?.vertices??[]}});
 if(cache.size>=64)cache.delete(cache.keys().next().value);cache.set(key,layout);return layout;
}
