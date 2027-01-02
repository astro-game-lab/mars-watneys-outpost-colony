// Explicit Renaissance graph restrictions shared by Guardian/progress helpers.
// Do not infer expedition routes from s.rovers (Frontier uses those as routes).
import {graph6,vertexTiles,isKnownLand,tileAt,landEdge,inventory6,coastVertex} from './geometry.js';
import {types} from '../world.js';
const occupiedSite=(s,tile,id)=>{
 const kind=tileAt(s,tile)?.resource,site=s.discovery.sites[tile];
 return kind==='unknown'||site?.kind==='pirate-outpost'||site?.kind==='research-station'&&!site.crews.some(c=>c.owner===id);
};
export function allowedDiscoveryVertex(s,id,vertex){
 const g=graph6(s),tiles=vertexTiles(g,vertex);
 return !!g.vertices[vertex]&&tiles.some(t=>isKnownLand(s,t))&&!tiles.some(t=>occupiedSite(s,t,id));
}
export function allowedDiscoveryRoad(s,id,edge){
 const g=graph6(s);
 return landEdge(s,g,edge)&&g.edges[edge].ends.every(v=>!vertexTiles(g,v).some(t=>occupiedSite(s,t,id)));
}
export function renaissanceExpansionTargets(s,id){
 const stock=inventory6(s,id),p=s.players[id],g=graph6(s),owned=Object.entries(s.buildings).filter(([v,b])=>b.owner===id&&b.kind==='habitat'&&allowedDiscoveryVertex(s,id,v));
 const priority=owned.some(([,b])=>b.rebuild);
 const out=[];
 if(p.hand.F>=1&&p.hand.W>=2&&(stock.base||priority))
  for(const [v,b] of owned)if(!priority||b.rebuild)out.push(v);
 // A wrecked Outpost must be rebuilt before consuming that reserve in a
 // different structure. A Depot cannot replace an existing Outpost.
 if(!priority&&stock.depot&&p.hand.F>=1&&p.hand.W>=1)
  for(const [v] of owned)if(coastVertex(s,g,v))out.push('depot|'+v);
 return out;
}
export function renaissanceNumberSites(s){
 // Standard production discs only, never search die indices, unopened
 // Mint numbers or non-resource special site markers.
 return s.tiles.filter(t=>types.includes(t.resource)&&[3,4,5,9,10,11].includes(t.number)).map(t=>t.id);
}
