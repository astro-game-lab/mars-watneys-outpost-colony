import { boardFor, requireRule } from "./world.js";

const prices = {
  deploy: {O:1,W:1}, promote: {O:1,W:1}, ready: {F:1}, perimeter: {M:2}
};

export function reserves(s,id) {
  const left=[2,2,2];
  const take=g=>{ if(g?.owner===id) left[g.rank-1]--; };
  Object.values(s.units).forEach(take);
  take(s.retreat?.unit);
  const walls=Object.values(s.buildings).filter(b=>b.owner===id&&b.perimeter).length;
  return {ranks:left,perimeter:3-walls};
}

// Expand only through open or friendly junctions. A rival can be a target,
// but never a bridge to another part of the network.
export function destinations(s,from,unit,retreat=false) {
  const {incident}=boardFor(s.config.seats);
  const seen=new Set([from]), queue=[from], result=[];
  for(const v of queue) for(const edge of incident[v]){
    if(s.roads[edge.id]!==unit.owner)continue;
    const next=edge.ends.find(x=>x!==v);
    if(seen.has(next)) continue;
    seen.add(next);
    const other=s.units[next], b=s.buildings[next];
    if(!other && !b)result.push(next);
    if(other && other.owner!==unit.owner && !retreat && other.rank<unit.rank)
      result.push(next);
    if((other??b)?.owner===unit.owner || (!other&&!b))queue.push(next);
  }
  return result;
}

export function unitActions(s,p,free=[]) {
  const out=[], stock=reserves(s,p.id);
  const can=type=>free.includes(type)||Object.entries(prices[type]).every(([k,n])=>p.hand[k]>=n);
  const {vertices,incident,graph}=boardFor(s.config.seats);
  if(stock.ranks[0] && can("deploy"))for(const vertex of vertices){
    if(!s.buildings[vertex] && !s.units[vertex] && incident[vertex].some(e=>s.roads[e.id]===p.id))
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
    for(const to of destinations(s,vertex,g))
      out.push({type:"relocate",vertex,to});
    if(s.pirate!==null && graph.vertices.get(vertex).tiles.includes(s.pirate))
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
    case "chase":g.ready=false;s.phase="pirate";s.resume="action";break;
    case "relocate":{
      const unit=s.units[to];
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
