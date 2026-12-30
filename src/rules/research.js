// Science Exchange rules.
// Public token counts are independent from ordinary card balances.
import {count,requireRule} from "./world.js";
export function researchSetup(profile,graph,first){
  const {seats}=profile;
  const sites=graph.markers.filter(m=>m.type==="research");
  requireRule(profile.scenarioId==="science-exchange"&&sites.length===profile.board.specials.researchSites&&
    Number.isInteger(first)&&first>=0&&first<seats,"Invalid research setup");
  const order=Array.from({length:seats},(_,j)=>(first+j)%seats);
  const placements=[...order,...order.toReversed(),...order].map((owner,j)=>({owner,yield:j>=2*seats}));
  return {placements,data:Array(seats).fill(0),reserve:profile.board.specials.reserve,
    sites:sites.map(({at,number,supply})=>({at,number,supply,linked:[]}))};
}
export function researchTerrain(graph){
  const forbidden=new Set(graph.markers.filter(m=>m.type==="research")
    .flatMap(m=>graph.vertices[m.at].tiles).filter(id=>{
      const t=graph.tiles.find(t=>t.id===id);
      return t.kind!=="open";
    }));
  return {habitats:graph.initial,landTargets:graph.tiles.filter(t=>t.kind==="land"&&!forbidden.has(t.id)).map(t=>t.id)};
}
// Walk every vertex-simple Rover path from an owned building. Ending at
// a station locks only that prefix. Further branches stay movable subject
// to the shared rules. A road cannot change type except at an own building.
export function researchPaths(graph,buildings,rovers,research,actor){
  const stations=new Set(research.sites.map(s=>s.at));
  const connected=new Set(),locked=new Set();
  function visit(v,seen,path){
    if(stations.has(v)){
      connected.add(v);
      for(const e of path)locked.add(e);
    }
    for(const edge of graph.incident[v]){
      if(rovers[edge]!==actor)continue;
      const end=graph.edges[edge].ends.find(w=>w!==v);
      if(seen.has(end))continue;
      visit(end,new Set([...seen,end]),[...path,edge]);
    }
  }
  for(const [v,piece] of Object.entries(buildings))if(piece.owner===actor)visit(v,new Set([v]),[]);
  return {connected,locked};
}
export function establish(research,actor,connected){
  const next=structuredClone(research);
  for(const site of next.sites){
    if(!connected.has(site.at)||site.linked.includes(actor))continue;
    site.linked.push(actor);
    if(site.supply>0){site.supply--;next.data[actor]++;}
  }
  return next;
}
export function researchProduction(research,roll){
  const next=structuredClone(research);
  const groups=next.sites.filter(t=>t.number===roll&&t.supply>0);
  const deficit=t=>Math.max(0,t.linked.length-t.supply);
  // Provisional simultaneous shortage policy. No iteration-order priority.
  const funded=groups.reduce((n,t)=>n+deficit(t),0)<=next.reserve;
  for(const site of groups){
    const gap=deficit(site);
    if(gap&&!funded)continue;
    next.reserve-=gap;
    site.supply-=site.linked.length-gap;
    for(const actor of site.linked)next.data[actor]++;
  }
  return {next};
}
export function researchThefts(s,graph,research){
  const actor=s.active;
  if(s.version===4&&!s.raid.arrivals)return [];
  const connected=research.sites.some(v=>v.linked.includes(actor));
  const land=new Set(researchTerrain(graph).landTargets);
  const out=[];
  for(const t of graph.tiles){
    const travel=t.kind==="open";
    if(travel?(!connected||t.id===s.travel):(!land.has(t.id)||t.id===s.pirate))continue;
    const piece=travel?"travel":"land";
    if(s.version===4&&s.chasePiece&&s.chasePiece!==piece)continue;
    const owners=new Set(travel?t.sides.map(e=>s.rovers[e]):t.corners.map(v=>s.buildings[v]?.owner));
    const len=out.length;
    for(const victim of owners){
      if(!Number.isInteger(victim)||victim===actor)continue;
      if(count(s.players[victim].hand))out.push({type:"pirate",piece,tile:t.id,victim});
      if(travel&&research.data[victim])out.push({type:"pirate",piece,tile:t.id,victim,takeData:true});
    }
    if(len===out.length)out.push({type:"pirate",piece,tile:t.id,victim:null});
  }
  if(connected&&s.travel!=="frame"&&(s.version!==4||s.chasePiece!=="land"))out.push({type:"pirate",piece:"travel",tile:"frame",victim:null});
  const lost=a=>s.players[a.victim]?.losses??Infinity;
  const min=Math.min(...out.map(lost));
  return s.config.fair?out.filter(a=>lost(a)===min):out;
}
export function stealData(s,graph,research,action){
  requireRule(action.takeData===true&&researchThefts(s,graph,research).some(a=>
    a.takeData&&a.piece===action.piece&&a.tile===action.tile&&a.victim===action.victim&&a.type===action.type),"Illegal data theft");
  research.data[action.victim]--;
  research.data[s.active]++;
  s.players[action.victim].losses++;
  s.travel=action.tile;
}
// Input scores include buildings, army and hidden VP, excluding route and data.
// A remaining tie is explicit until an official further tiebreak is verified.
export function researchResult(research,scores,active,endOfTurn,goal=14){
  const points=scores.map((n,i)=>n+Math.floor(research.data[i]/2));
  if(points[active]>=goal)return {points,winners:[active]};
  if(!endOfTurn||research.sites.filter(s=>!s.supply).length<5)return {points,winners:[]};
  const max=Math.max(...points);
  const top=points.flatMap((p,i)=>p===max?[i]:[]);
  const most=Math.max(...top.map(i=>research.data[i]));
  return {points,winners:top.filter(i=>research.data[i]===most)};
}
