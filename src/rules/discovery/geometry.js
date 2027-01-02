import {discoveryMap} from '../../discovery-maps.js';
import {RULES6,caps6} from '../../discovery-profiles.js';
import {types} from '../world.js';
export const map6=s=>s.discoveryGeometry&&s.geometry?{graph:s.geometry,public:s.discoveryGeometry,starts:s.discoveryStarts}:discoveryMap(s.config,s.layout);
export const graph6=s=>map6(s).graph;
export const around=(g,v)=>g.incident?.[v]??Object.entries(g.edges).filter(([,e])=>e.ends.includes(v)).map(([id])=>id);
export const tileAt=(s,id)=>s.tiles.find(t=>t.id===id);
export const isKnownLand=(s,id)=>{const t=tileAt(s,id);return !!t&&(types.includes(t.resource)||t.resource==='B'||t.resource==='mint'||t.resource==='research-station'||t.resource==='survey-basin');};
export const isOpen=(s,id)=>tileAt(s,id)?.resource==='open'||tileAt(s,id)?.resource==='meteorite-field'||tileAt(s,id)?.resource==='mission-control';
export const vertexTiles=(g,v)=>g.vertices[v]?.tiles??[];
export const openEdge=(s,g,e)=>!!g.edges[e]&&(g.edges[e].tiles.some(t=>isOpen(s,t))||g.edges[e].tiles.length===1);
export const landEdge=(s,g,e)=>!!g.edges[e]&&g.edges[e].tiles.some(t=>isKnownLand(s,t))&&!g.edges[e].tiles.some(t=>tileAt(s,t)?.resource==='unknown'||s.discovery.sites[t]?.kind==='pirate-outpost');
export const coastVertex=(s,g,v)=>vertexTiles(g,v).some(t=>isKnownLand(s,t))&&around(g,v).some(e=>openEdge(s,g,e));
export const unknownAt=(s,g,e)=>[...new Set(g.edges[e].ends.flatMap(v=>vertexTiles(g,v)).filter(t=>tileAt(s,t)?.resource==='unknown'))].sort();
export const settledCount=(s,e,except)=>Object.values(s.discovery.rovers).filter(r=>r.id!==except&&r.edge===e&&!r.inTransit).length;
export const adjacentEdges=(g,e)=>[...new Set(g.edges[e]?.ends.flatMap(v=>around(g,v))??[])].filter(id=>id!==e);
export const depotAdjacent=(g,edge,v)=>g.edges[edge]?.ends.includes(v);
export const capacity=cargo=>cargo.reduce((n,x)=>n+(['colonist','meteorite'].includes(x.kind)?2:1),0);
export const legalCapacity=cargo=>capacity(cargo)<=RULES6.movement.cargoCapacity;
export function inventory6(s,id){
 const d=s.discovery,stock={road:RULES6.stock.road,habitat:RULES6.stock.habitat,depot:RULES6.stock.depot,rover:RULES6.stock.rover,colonist:RULES6.stock.colonist,crew:caps6(s).crews?RULES6.stock.crew:0,base:caps6(s).outposts};
 for(const owner of Object.values(s.roads))if(owner===id)stock.road--;
 for(const b of Object.values(s.buildings))if(b.owner===id){stock[b.kind]--;if(b.rebuild){stock.habitat++;stock.base--;}}
 for(const r of Object.values(d.rovers))if(r.owner===id){stock.rover--;for(const c of r.cargo)if(c.kind==='colonist'||c.kind==='crew')stock[c.kind]--;}
 for(const r of Object.values(d.depots))if(r.owner===id)for(const c of r.cargo)if(c.kind==='colonist'||c.kind==='crew')stock[c.kind]--;
 for(const site of Object.values(d.sites))for(const crew of site.crews??[])if(crew.owner===id)stock.crew--;
 return stock;
}
export function legalVertex(s,g,v,owner,{found=false,initial=false}={}){
 if(!g.vertices[v]||s.buildings[v]||s.units?.[v]||!vertexTiles(g,v).some(t=>isKnownLand(s,t))||vertexTiles(g,v).some(t=>tileAt(s,t)?.resource==='unknown'))return false;
 if(around(g,v).some(e=>g.edges[e].ends.some(x=>x!==v&&s.buildings[x])))return false;
 if(vertexTiles(g,v).some(t=>{const site=s.discovery.sites[t];return site?.kind==='pirate-outpost'||site?.kind==='research-station'&&!site.crews.some(c=>c.owner===owner);}))return false;
 const regions=map6(s).public.regions;
 if(initial&&!vertexTiles(g,v).some(t=>regions[t]==='home'&&isKnownLand(s,t)))return false;
 if(found&&(!vertexTiles(g,v).some(t=>['north','south'].includes(regions[t])&&isKnownLand(s,t))||!coastVertex(s,g,v)))return false;
 if(!initial&&!found&&vertexTiles(g,v).every(t=>regions[t]!=='home')&&!vertexTiles(g,v).some(t=>isKnownLand(s,t)))return false;
 return true;
}
export function roadChoices6(s,id,initialAnchor=null){
 const g=graph6(s);if(!inventory6(s,id).road)return [];
 return Object.entries(g.edges).filter(([e,a])=>s.roads[e]===undefined&&landEdge(s,g,e)&&a.ends.every(v=>!vertexTiles(g,v).some(t=>{const site=s.discovery.sites[t];return tileAt(s,t)?.resource==='unknown'||site?.kind==='pirate-outpost'||site?.kind==='research-station'&&!site.crews.some(c=>c.owner===id);}))&&a.ends.some(v=>initialAnchor?v===initialAnchor:s.buildings[v]?s.buildings[v].owner===id:s.units?.[v]?s.units[v].owner===id:around(g,v).some(x=>s.roads[x]===id))).map(([edge])=>({type:'road',edge}));
}
export function habitatChoices6(s,id){
 if(!inventory6(s,id).habitat)return [];const g=graph6(s);
 return Object.keys(g.vertices).filter(v=>legalVertex(s,g,v,id)&&around(g,v).some(e=>s.roads[e]===id)).map(vertex=>({type:'habitat',vertex}));
}
export function roverBuildChoices(s,id,vertex=null,replacing=false){
 const g=graph6(s);if(!replacing&&!inventory6(s,id).rover)return [];
 return Object.entries(s.discovery.depots).filter(([v,d])=>d.owner===id&&(!vertex||v===vertex)).flatMap(([v])=>around(g,v).filter(e=>openEdge(s,g,e)&&!unknownAt(s,g,e).length&&settledCount(s,e)===0).map(edge=>({type:'buildDiscoveryRover',vertex:v,edge})));
}
