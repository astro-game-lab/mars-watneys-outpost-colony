// Frontier-only Sentinel hazard. Every entity has one identity; a cleared
// entity never goes back into supply, even before the initial gathering ends.
import {count,requireRule} from "./world.js";
import {geometry} from "./frontier.js";
const state=s=>s.scenario.outbreak;
export function initializeOutbreak(s,g){
 const sources=g.markers.filter(m=>m.type==="outbreak-source").map(m=>m.at);
 requireRule(sources.length===3&&new Set(sources).size===3,"Invalid Sentinel sources");
 s.scenario.outbreak={sources,supply:Array.from({length:18},(_,i)=>"sentinel-"+i),
  occupied:{},cleared:[],deployed:0};
}
export function occupiedTile(s,key){return !!state(s)?.occupied[key]?.length;}
export function blockedRoad(s,key,g=geometry(s)){
 if(!state(s))return false;
 const tiles=g.edges[key]?.tiles;
 return tiles?.length===2&&tiles.every(k=>occupiedTile(s,k));
}
export function blockedBuilding(s,key,g=geometry(s)){
 if(!state(s))return false;
 const tiles=g.vertices[key]?.tiles;
 // Missing third tile is the frame/coast, and an open tile can never be occupied.
 return tiles?.length===3&&tiles.every(k=>occupiedTile(s,k));
}
export function outbreakView(s){
 const p=state(s),g=geometry(s);
 return {occupied:Object.fromEntries(Object.entries(p.occupied).map(([k,ids])=>[k,ids.length])),
  remaining:p.supply.length,cleared:p.cleared.length,deployed:p.deployed,
  blockedRoads:Object.keys(s.roads).filter(k=>blockedRoad(s,k,g)),
  blockedBuildings:Object.keys(s.buildings).filter(k=>blockedBuilding(s,k,g))};
}
export function gather(s){
 const p=state(s),n=Math.min(s.config.seats===3?3:2,p.supply.length);
 for(let i=0;i<n;i++){
   // Even distribution; source ordering is stable for ties.
   const dest=p.sources.reduce((a,b)=>(p.occupied[b]?.length??0)<(p.occupied[a]?.length??0)?b:a);
   (p.occupied[dest]??=[]).push(p.supply.pop());p.deployed++;
 }
}
export function spread(s,total){
 const p=state(s);if(!p||p.deployed!==18||total===7)return;
 const g=geometry(s),occupied=new Set(Object.keys(p.occupied));
 // Snapshot eligibility before any new placement. Every eligible matching
 // hex gets at most one, drawn from the fullest barren source globally.
 const targets=s.tiles.filter(t=>t.number===total&&!occupied.has(t.id)&&
   g.tiles.find(x=>x.id===t.id).neighbors.some(k=>occupied.has(k)));
 for(const t of targets){
   const source=p.sources.reduce((a,b)=>(p.occupied[b]?.length??0)>(p.occupied[a]?.length??0)?b:a);
   if(!p.occupied[source]?.length)break;
   p.occupied[t.id]=[p.occupied[source].pop()];
   if(!p.occupied[source].length)delete p.occupied[source];
 }
}
export function clearSentinel(s,key){
 const p=state(s);requireRule(occupiedTile(s,key),"No Sentinel to clear");
 p.cleared.push(p.occupied[key].pop());
 if(!p.occupied[key].length)delete p.occupied[key];
}
export function victimActions(s,id){
 if(id!==s.active)return [];
 const opponents=s.players.filter(p=>p.id!==id&&count(p.hand)>0);
 const min=Math.min(...opponents.map(p=>p.losses));
 return opponents.filter(p=>!s.config.fair||p.losses===min).map(p=>({type:"takeResource",victim:p.id}));
}
