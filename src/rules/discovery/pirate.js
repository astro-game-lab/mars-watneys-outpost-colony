// Discovery's mobile expedition pirate, independent of permanent Frontier
// routes. Placement/theft form a single authoritative command; chase can
// enter that mandatory choice, then resume exactly the original phase.
import {types,requireRule} from "../world.js";
import {missionGeometry,discoveryState,selectedMissionRover,tileById,touchesTile,onTile,nextMissionSerial,requireMissionAction} from "./mission-utils.js";

function pirateEnabled(d){return !!d?.pirate;}
function resourceKeys(p){return types.filter(k=>(p.hand[k]??0)>0);}
const hasResources=p=>resourceKeys(p).length>0;
const eligible=(s,id)=>hasResources(s.players[id])||(discoveryState(s).credits[id]??0)>0;
const revealedSea=(s,id)=>!!tileById(s,id)&&tileById(s,id).resource!=="unknown"&&
  (["open","meteorite-field"].includes(tileById(s,id).resource)||discoveryState(s).sites?.[id]?.kind==="meteorite-field");
function placementTiles(s,map){
  const {topo,pub}=missionGeometry(map),d=discoveryState(s),
    excluded=new Set(pub.pirateExcluded??[]),regions=pub.regions??{};
  const home=t=>regions[t]==="home"||tileById(s,t)?.region==="home";
  // Only edge adjacency to the starting island excludes a sea hex.
  return topo.tiles.filter(t=>t.id!==d.pirate.hex&&!excluded.has(t.id)&&
    revealedSea(s,t.id)&&!topo.neighbors(t.id).some(home));
}
function placementChoices(s,actor,map){
  const d=discoveryState(s),{topo}=missionGeometry(map),out=[];
  for(const tile of placementTiles(s,map)){
    const others=[...new Set(Object.values(d.rovers)
      .filter(r=>r.owner!==actor&&onTile(topo,r.edge,tile.id)&&eligible(s,r.owner))
      .map(r=>r.owner))].sort((a,b)=>a-b);
    if(!others.length)out.push({type:"discoveryPirate",tile:tile.id,victim:null});
    else for(const victim of others)out.push({type:"discoveryPirate",tile:tile.id,victim});
  }
  // As elsewhere in Colony, Fair restricts the global set of legal
  // tile/victim choices to the lowest robbery tally when a victim exists.
  if(!s.config?.fair)return out;
  const eligibleChoices=out.filter(a=>a.victim!==null);
  if(!eligibleChoices.length)return out;
  const min=Math.min(...eligibleChoices.map(a=>s.players[a.victim].losses??0));
  return eligibleChoices.filter(a=>(s.players[a.victim].losses??0)===min);
}
export function pirateActions(s,actor,map){
  const d=discoveryState(s);
  if(!pirateEnabled(d))return [];
  if(d.pirate.pending)return d.pirate.pending.actor===actor?placementChoices(s,actor,map):[];
  const r=selectedMissionRover(s,actor),{topo}=missionGeometry(map);
  if(!r||r.moved||r.chased||d.pirate.owner===actor||d.pirate.owner==null||!d.pirate.hex||
      !touchesTile(topo,r.edge,d.pirate.hex)||!placementChoices(s,actor,map).length)return [];
  return [{type:"discoveryChasePirate",rover:r.id}];
}
export function beginPiratePlacement(s,actor,resume,map){
  const d=discoveryState(s);
  if(!pirateEnabled(d))return false;
  requireRule(!d.pirate.pending,"Pirate placement already pending");
  if(!placementChoices(s,actor,map).length)return false;
  d.pirate.pending={actor,resume,from:d.pirate.hex??null};
  s.phase="discoveryPirate";
  return true;
}
export function pirateMoveTribute(s,actor,rover,to,map){
  const d=discoveryState(s);
  if(!pirateEnabled(d)||d.pirate.owner===actor||d.pirate.owner==null||!d.pirate.hex||rover.tributePaid)return 0;
  const {topo}=missionGeometry(map);
  return Number(onTile(topo,rover.edge,d.pirate.hex)||onTile(topo,to,d.pirate.hex));
}
export function payPirateTribute(s,actor,rover,to,map){
  const d=discoveryState(s),tribute=pirateMoveTribute(s,actor,rover,to,map);
  requireRule(rover.owner===actor&&d.credits[actor]>=tribute,"Cannot pay Pirate tribute");
  if(tribute){d.credits[actor]-=tribute;rover.tributePaid=true;}
  return tribute;
}
function take(s,actor,victim,draw){
  if(victim===null)return;
  const d=discoveryState(s),other=s.players[victim],mine=s.players[actor];
  const keys=resourceKeys(other);
  if(keys.length){
    let n=draw(keys.reduce((a,k)=>a+other.hand[k],0));
    const key=keys.find(k=>(n-=other.hand[k])<0);
    requireRule(!!key,"Invalid Pirate theft outcome");
    other.hand[key]--;mine.hand[key]++;
  }else{
    requireRule(d.credits[victim]>0,"No stealable Credit");
    d.credits[victim]--;d.credits[actor]++;
  }
  other.losses=(other.losses??0)+1;
}
export function pirateStep(s,actor,a,map,draw){
  const d=discoveryState(s);
  requireMissionAction(pirateActions(s,actor,map),a);
  if(a.type==="discoveryChasePirate"){
    const r=d.rovers[a.rover];r.chased=true;
    const die=draw(6)+1,bonuses=d.benefits?.[actor]?.intelligence??[],
      success=die===6||bonuses.includes(die);
    d.lastChase={actor,rover:r.id,die,success,serial:nextMissionSerial(d)};
    if(success)requireRule(beginPiratePlacement(s,actor,"movement",map),"Missing Pirate placement choice");
    return false;
  }
  if(a.type==="discoveryPirate"){
    const resume=d.pirate.pending.resume;
    d.pirate.owner=actor;d.pirate.hex=a.tile;
    const site=d.sites?.[a.tile];
    if(site?.kind==="meteorite-field"&&site.meteorite){
      site.meteorite=null;d.meteoriteSupply++;
    }
    take(s,actor,a.victim,draw);
    delete d.pirate.pending;s.phase=resume;
    return true;
  }
  throw Error("Unsupported Discovery Pirate action");
}
