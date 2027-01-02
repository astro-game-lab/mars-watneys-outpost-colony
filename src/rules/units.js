import {caps5} from "../prosperity-profiles.js";
import {caps6} from "../discovery-profiles.js";
import {graph6} from "./discovery/geometry.js";
import {allowedDiscoveryVertex,allowedDiscoveryRoad} from "./discovery/crossover.js";
import { boardFor, requireRule } from "./world.js";
import {geometry} from "./frontier.js";
import {topologyView} from "./topology.js";
import {v4Spec} from "../v4-profiles.js";
import {homeVertex,permittedRemoteUnit} from "./v4-pipeline.js";
import {encounterDestinations,recordCrossing,confrontAllowed,confront} from "./v4-encounters.js";

// Existing v3 profile is unchanged. V4 reads the same topology through
// a neutral adapter; only its mixed route traversal changes.
function network(s){
  if(![4,5,6].includes(s.version))return boardFor(s.config.seats);
  const t=topologyView(caps6(s)?graph6(s):geometry(s));
  return {vertices:t.vertices.map(v=>v.id),edges:t.edges,
    incident:Object.fromEntries(t.vertices.map(v=>[v.id,t.incident(v.id)])),
    graph:{tiles:t.tiles,vertices:{get:t.vertex},edges:{get:t.edge}}};
}
const owns=(s,e,id)=>s.roads[e.id]===id||s.version===4&&s.rovers[e.id]===id;
const prices = {
  deploy: {O:1,W:1}, promote: {O:1,W:1}, ready: {F:1}, perimeter: {M:2}
};

export function reserves(s,id) {
  const left=[2,2,2];
  const take=g=>{ if(g?.owner===id) left[g.rank-1]--; };
  Object.values(caps5(s)?.invasion?s.scenario.invasion.guardians:s.units??{}).forEach(take);
  take(s.retreat?.unit);
  const walls=Object.values(s.buildings).filter(b=>b.owner===id&&b.perimeter).length;
  return {ranks:left,perimeter:3-walls};
}

// Expand only through open or friendly junctions. A rival can be a target,
// but never a bridge to another part of the network.
function ordinaryDestinations(s,from,unit,retreat=false) {
  const {incident}=network(s);
  const seen=new Set([from]), queue=[from], result=[];
  for(const v of queue) for(const edge of incident[v]){
    if(!owns(s,edge,unit.owner)||caps6(s)&&!allowedDiscoveryRoad(s,unit.owner,edge.id))continue;
    const next=edge.ends.find(x=>x!==v);
    if(seen.has(next)||caps6(s)&&!allowedDiscoveryVertex(s,unit.owner,next)) continue;
    seen.add(next);
    const other=s.units[next], b=s.buildings[next];
    if(!other && !b && (s.version!==4||permittedRemoteUnit(s,next)))result.push(next);
    if(other && other.owner!==unit.owner && !retreat && other.rank<unit.rank && (s.version!==4||permittedRemoteUnit(s,next)))
      result.push(next);
    if((other??b)?.owner===unit.owner || (!other&&!b))queue.push(next);
  }
  return result;
}

export function destinations(s,from,unit,retreat=false){
 if(s.version===4&&s.scenario.encounters)
   return encounterDestinations(s,from,unit,retreat,()=>ordinaryDestinations(s,from,unit,retreat));
 return ordinaryDestinations(s,from,unit,retreat);
}
export function unitActions(s,p,free=[]) {
  const out=[], stock=reserves(s,p.id);
  const can=type=>free.includes(type)||Object.entries(prices[type]).every(([k,n])=>p.hand[k]>=n);
  const {vertices,incident,graph}=network(s);
  if(stock.ranks[0] && can("deploy"))for(const vertex of vertices){
    if(!s.buildings[vertex] && !s.units[vertex] && (s.version!==4||homeVertex(s,vertex))&&(s.version!==6||allowedDiscoveryVertex(s,p.id,vertex))&&incident[vertex].some(e=>owns(s,e,p.id)&&(s.version!==6||allowedDiscoveryRoad(s,p.id,e.id))))
      out.push({type:"deploy",vertex});
  }
  if(stock.perimeter && can("perimeter"))for(const [vertex,b] of Object.entries(s.buildings)){
    if(b.owner===p.id && b.kind==="base" && !b.perimeter)out.push({type:"perimeter",vertex});
  }
  for(const [vertex,g] of Object.entries(s.units)){
    if(g.owner!==p.id)continue;
    if(!g.ready && can("ready"))out.push({type:"ready",vertex});
    if(stock.ranks[g.rank] && g.promoted!==s.turn && (g.rank===1||p.tracks.security>=3) && can("promote"))
      out.push({type:"promote",vertex});
    if(!g.ready || g.activated===s.turn)continue;
    if(s.version===4&&confrontAllowed(s,vertex,p.id))out.push({type:"confront",vertex});
    for(const to of destinations(s,vertex,g))
      out.push({type:"relocate",vertex,to});
    if(s.version===4){
      const caps=v4Spec(s.config).capabilities;
      if(s.raid.arrivals){
        if(caps.landPirate&&s.pirate!==null&&graph.vertices.get(vertex).tiles.includes(s.pirate))
          out.push({type:"chase",vertex,piece:"land"});
        if(caps.travelPirate&&s.travel!==null&&graph.vertices.get(vertex).tiles.includes(s.travel))
          out.push({type:"chase",vertex,piece:"travel"});
      }
    }else if(s.version!==6&&s.pirate!==null && graph.vertices.get(vertex).tiles.includes(s.pirate))
      out.push({type:"chase",vertex});
  }
  return out;
}

export function retreatActions(s,id) {
  const {unit,from}=s.retreat;
  return id===unit.owner ? destinations(s,from,unit,true).map(vertex=>({type:"retreat",vertex})) : [];
}

export function unitStep(s,p,c,pay) {
  const {type,vertex,to}=c;
  if(Object.hasOwn(prices,type))pay(prices[type]);
  const g=s.units[vertex];
  switch(type){
    case "deploy":
      s.units[vertex]={id:"unit-"+s.revision,owner:p.id,rank:1,ready:false};
      break;
    case "perimeter":s.buildings[vertex].perimeter=true;break;
    case "ready":g.ready=true;g.activated=s.turn;break;
    case "promote":g.rank++;g.promoted=s.turn;break;
    case "chase":g.ready=false;s.phase="pirate";s.resume="action";if(s.version===4)s.chasePiece=c.piece;break;
    case "confront":confront(s,vertex,p.id);break;
    case "relocate":{
      const unit=s.units[to];
      if(s.version===4)recordCrossing(s,vertex,to,g);
      delete s.units[vertex];
      g.ready=false;s.units[to]=g;
      if(unit && destinations(s,to,unit,true).length){
        s.retreat={unit,from:to};
        s.phase="retreat";
      }
      break;
    }
    case "retreat":
      s.units[vertex]=s.retreat.unit;
      delete s.retreat;s.phase="action";break;
    default:throw Error("Unsupported unit action");
  }
}

export function downgrade(s,vertex) {
  const b=s.buildings[vertex];
  requireRule(b?.kind==="base" && !b.baseTrack,"Invalid downgrade");
  const reserveUsed=Object.values(s.buildings).filter(x=>x.owner===b.owner&&x.kind==="habitat"&&!x.rebuild).length;
  s.buildings[vertex]={kind:"habitat",owner:b.owner,...(reserveUsed>=5?{rebuild:true}:{})};
}
