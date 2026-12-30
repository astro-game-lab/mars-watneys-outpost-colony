// Remote Guardian exploration. The rank tape is private, deterministic and
// independent of the public layout. A failed encounter discloses rank only
// to the attempting player; all seats do see the outcome and public score.
import {shuffle,requireRule} from "./world.js";
import * as F from "./frontier.js";
const state=s=>s.scenario.encounters;
export function initializeEncounters(s,g,draw){
 const sites=g.markers.filter(m=>m.type==="sentinel");
 requireRule(sites.length===19,"Invalid encounter inventory");
 const ranks=shuffle([...Array(6).fill(1),...Array(7).fill(2),...Array(6).fill(3)],draw);
 const stock={},markers={};
 sites.forEach((m,i)=>{const id="sentinel-"+i;stock[id]=ranks[i];markers[m.at]=id;});
 s.scenario.encounters={stock,markers,known:s.players.map(()=>({})),
  claimed:s.players.map(()=>[]),crossed:s.players.map(()=>null),
  home:g.regions.home,remote:g.regions.remote,last:null};
}
export function encounterRemote(s,v){
 const p=state(s);if(!p)return false;
 const tiles=F.geometry(s).vertices[v]?.tiles??[];
 return tiles.some(k=>p.remote.includes(k))&&!tiles.some(k=>p.home.includes(k));
}
export function remoteCoast(s,v){
 if(!encounterRemote(s,v))return false;
 const g=F.geometry(s),p=state(s);
 return g.incident[v].some(key=>{
   const e=g.edges[key];return e.tiles.some(k=>p.remote.includes(k))&&
     (e.tiles.length===1||e.tiles.some(k=>s.tiles.find(t=>t.id===k).resource==="open"));
 });
}
export function encounterRoad(s,e){const p=state(s);return !p||!e.tiles.some(k=>p.remote.includes(k));}
export function encounterHabitat(s,v){return !state(s)||!encounterRemote(s,v)||remoteCoast(s,v);}
export function encounterUpgrade(s,v){return !state(s)||!encounterRemote(s,v);}
export function encounterDefense(s,v){
 if(!state(s))return true;
 return !encounterRemote(s,v)&&F.geometry(s).vertices[v].tiles.some(k=>F.land(s.tiles.find(t=>t.id===k)));
}
export function encounterPoints(s,id){return state(s)?.claimed[id].length??0;}
export function encounterWon(s,id){return encounterPoints(s,id)>=6;}
export function encounterView(s,viewer){
 const p=state(s),known=Number.isInteger(viewer)?p.known[viewer]??{}:{};
 return {locations:Object.keys(p.markers).map(vertex=>({vertex,...(known[p.markers[vertex]]?{rank:known[p.markers[vertex]]}:{})})),
   counts:p.claimed.map(x=>x.length),crossed:p.crossed.map(Boolean),
   last:p.last?{actor:p.last.actor,vertex:p.last.vertex,success:p.last.success,
     ...(viewer===p.last.actor?{rank:p.last.rank}:{})}:null};
}
const owns=(s,e,id)=>s.roads[e]===id||s.rovers[e]===id;
const available=(s,v)=>!s.units[v]&&!s.buildings[v];
function adjacent(g,v,p){
 return g.incident[v].filter(e=>g.edges[e].tiles.some(k=>p.remote.includes(k)))
   .map(e=>g.edges[e].ends.find(w=>w!==v));
}
function crossingOptions(s,from,unit,retreat){
 if(retreat||state(s).crossed[unit.owner])return [];
 const p=state(s),g=F.geometry(s),seen=new Set([from]),queue=[from],result=new Set();
 let homeAnchor=false;
 for(const v of queue){
   if(s.buildings[v]?.owner===unit.owner&&g.vertices[v].tiles.some(k=>p.home.includes(k)))homeAnchor=true;
   for(const edge of g.incident[v]){
   if(!owns(s,edge,unit.owner))continue;
   const next=g.edges[edge].ends.find(w=>w!==v);if(seen.has(next))continue;seen.add(next);
   const other=s.units[next],b=s.buildings[next];
   if(encounterRemote(s,next)){
     if(!remoteCoast(s,next))continue;
     if(available(s,next)||other&&other.owner!==unit.owner&&other.rank<unit.rank)result.add(next);
     else if(b?.owner===unit.owner){
       for(const w of adjacent(g,next,p))if(remoteCoast(s,w)&&available(s,w))result.add(w);
     }
     continue;
   }
   if(!other&&!b||(other??b)?.owner===unit.owner)queue.push(next);
   }
 }
 return homeAnchor?[...result]:[];
}
export function encounterDestinations(s,from,unit,retreat,ordinary){
 if(!state(s))return ordinary();
 const p=state(s),g=F.geometry(s);
 if(!encounterRemote(s,from))return [...new Set([...ordinary().filter(v=>!encounterRemote(s,v)),...crossingOptions(s,from,unit,retreat)])];
 if(retreat)return Object.keys(g.vertices).filter(v=>encounterRemote(s,v)&&available(s,v));
 const seen=new Set([from]),queue=[[from,0]],result=[];
 for(const [v,d] of queue){
   if(d===3)continue;
   for(const next of adjacent(g,v,p)){
     if(seen.has(next)||!encounterRemote(s,next))continue;seen.add(next);
     const other=s.units[next],b=s.buildings[next];
     if(!remoteCoast(s,next)&&(available(s,next)||other&&other.owner!==unit.owner&&other.rank<unit.rank))result.push(next);
     if(!other&&!b||(other??b)?.owner===unit.owner)queue.push([next,d+1]);
   }
 }
 return result;
}
export function recordCrossing(s,from,to,unit){
 if(state(s)&&!encounterRemote(s,from)&&encounterRemote(s,to)){
   requireRule(!state(s).crossed[unit.owner],"Guardian already crossed");
   state(s).crossed[unit.owner]=unit.id;
 }
}
export function confrontAllowed(s,v,id){
 const p=state(s),u=s.units[v];
 return !!p&&Object.hasOwn(p.markers,v)&&u?.owner===id&&u.ready&&u.activated!==s.turn;
}
export function confront(s,v,id){
 requireRule(confrontAllowed(s,v,id),"Unavailable encounter");
 const p=state(s),u=s.units[v],marker=p.markers[v],rank=p.stock[marker];
 const success=u.rank>=rank;
 u.ready=false;p.known[id][marker]=rank;p.last={actor:id,vertex:v,rank,success};
 if(success){delete p.markers[v];p.claimed[id].push(marker);}
}
