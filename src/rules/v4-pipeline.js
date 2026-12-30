// Water Lifeline infrastructure is shared, and awards are credited only
// at the moment the second ready Guardian qualifies on a segment.
import {requireRule} from "./world.js";
import * as F from "./frontier.js";
const pipeline=s=>s.scenario.pipeline;
export function initializePipeline(s,g){
 const marker=type=>g.markers.find(m=>m.type===type)?.at??null;
 const sites=Object.fromEntries(g.markers.filter(m=>m.type==="pipeline").map(m=>[m.at,false]));
 requireRule(Object.keys(sites).length===9&&marker("basin")&&marker("lake"),"Invalid pipeline");
 s.scenario.pipeline={sites,complete:false,credits:s.players.map(()=>0),basin:marker("basin"),
   lake:marker("lake"),dry:g.markers.filter(m=>m.type==="dry").map(m=>m.at),
   home:g.regions.home,remote:g.regions.remote};
}
export function pipelineView(s){
 const p=pipeline(s);
 return {sites:{...p.sites},complete:p.complete,credits:[...p.credits],dry:[...p.dry],basin:p.basin};
}
export function pipelinePoints(s,id){return pipeline(s)?.credits[id]??0;}
export function dryTile(s,id){const p=pipeline(s);return !!p&&!p.complete&&p.dry.includes(id);}
export function homeVertex(s,v){
 const p=pipeline(s)??s.scenario.encounters;
 if(!p)return true;
 return F.geometry(s).vertices[v].tiles.some(k=>p.home.includes(k));
}
export function remoteVertex(s,v){
 const p=pipeline(s)??s.scenario.encounters;
 return !!p&&!homeVertex(s,v)&&F.geometry(s).vertices[v].tiles.some(k=>p.remote.includes(k));
}
export function isCoastal(s,v){
 const p=pipeline(s)??s.scenario.encounters,g=F.geometry(s);
 const tiles=new Map(s.tiles.map(t=>[t.id,t]));
 return g.incident[v].some(e=>{
   const edge=g.edges[e],adj=edge.tiles;
   return adj.some(k=>p.home.includes(k)&&F.land(tiles.get(k)))&&
     (adj.length===1||adj.some(k=>tiles.get(k).resource==="open"&&k!==p.lake&&k!==p.basin));
 });
}
export function waterRouteAllowed(s,edge,kind,id,remove=null){
 const p=pipeline(s);
 if(!p)return true;
 if(kind==="road")return edge.tiles.some(k=>p.home.includes(k)&&F.land(s.tiles.find(t=>t.id===k)))&&
   (s.phase!=="initialRoad"||!isCoastal(s,s.anchor));
 if(s.phase==="initialRoad"&&!isCoastal(s,s.anchor))return false;
 const open=edge.tiles.some(k=>k!==p.lake&&k!==p.basin&&s.tiles.find(t=>t.id===k).resource==="open");
 return edge.tiles.length===1||open;
}
export function roverBranchAllowed(s,v,id,remove=null){
 const p=pipeline(s);if(!p||s.buildings[v]?.owner===id)return true;
 return F.geometry(s).incident[v].filter(k=>k!==remove&&s.rovers[k]===id).length<2;
}
export function permittedRemoteUnit(s,v){
 if(!pipeline(s)||!remoteVertex(s,v))return true;
 const g=F.geometry(s),p=pipeline(s);
 return g.vertices[v].tiles.some(k=>p.remote.includes(k)&&s.tiles.find(t=>t.id===k)?.resource==="hub")||
   s.stations.some(t=>g.edges[t.edge].ends.includes(v));
}
export function miningClaims(s,total,request){
 const p=pipeline(s);if(!p||p.complete||total!==8)return;
 const g=F.geometry(s);
 for(const id of p.remote){
   const tile=s.tiles.find(t=>t.id===id);if(tile.resource!=="hub")continue;
   const owners=new Set(g.tiles.find(t=>t.id===id).corners.map(v=>s.units[v]?.owner).filter(Number.isInteger));
   for(const actor of owners)request(s,actor);
 }
}
export function stationGuardian(s,edge,id){
 const p=pipeline(s);if(!p)return false;
 const g=F.geometry(s);return g.edges[edge].ends.some(v=>remoteVertex(s,v)&&s.units[v]?.owner===id);
}
export function pipelineUpdate(s){
 const p=pipeline(s);if(!p||p.complete)return;
 const g=F.geometry(s);
 const build=[];
 for(const [id,done] of Object.entries(p.sites)){
   if(done)continue;
   const ready=g.tiles.find(t=>t.id===id).corners.map(v=>s.units[v]).filter(g=>g?.ready);
   if(ready.length>=2)build.push([id,ready.slice(0,2)]);
 }
 // Collect simultaneous eligibility before auto-completing the last segment.
 for(const [id,ready] of build){p.sites[id]=true;for(const unit of ready)p.credits[unit.owner]++;}
 if(Object.values(p.sites).filter(Boolean).length>=8){
   for(const id of Object.keys(p.sites))p.sites[id]=true;
   p.complete=true;s.tiles.find(t=>t.id===p.basin).resource="open";
   if(s.pirate===p.basin)s.pirate=null;
 }
}
