// Discovery missions use physical cargo and revealed facilities. No private
// cards, concealed layout or client-supplied outcomes determine legal choices.
import {requireRule} from "../world.js";
import {discoveryState,missionGeometry,cargoSize,selectedMissionRover,tileById,touchesTile,nextMissionSerial,newCargo,removeCargo,requireMissionAction} from "./mission-utils.js";

export const MISSION_MILESTONES=Object.freeze({
  liberation:Object.freeze([0,1,1,2,2,2,3,3]),
  recovery:Object.freeze([0,1,1,2,2,2,3,3]),
  innovation:Object.freeze([0,1,1,2,2,3,3])
});
export const meteoriteStock=seats=>seats>4?8:6;
export function initMissionTrack(steps,milestones,seats){
  requireRule(Number.isInteger(steps)&&steps>0&&milestones.length===steps+1&&
    milestones[0]===0&&milestones.every((n,i)=>Number.isInteger(n)&&n>=0&&(!i||n>=milestones[i-1]))&&
    Number.isInteger(seats)&&seats>=3&&seats<=6,"Invalid Discovery mission track");
  return {positions:Array(seats).fill(0),leader:null,steps,milestones:[...milestones],
    arrivals:Array(seats).fill(null)};
}
export function missionTracks(seats,kinds){
  return Object.fromEntries(kinds.map(k=>{
    const milestones=MISSION_MILESTONES[k];requireRule(!!milestones,"Invalid Discovery mission");
    return [k,initMissionTrack(milestones.length-1,milestones,seats)];
  }));
}
export function advanceMission(s,kind,actor,n=1){
  const d=discoveryState(s),track=d.missions?.[kind];
  requireRule(!!track&&Number.isInteger(actor)&&actor>=0&&actor<s.players.length&&
    Number.isInteger(n)&&n>=0,"Invalid Discovery mission advance");
  const old=track.positions[actor],position=Math.min(track.steps,old+n);
  if(position===old)return false;
  track.positions[actor]=position;
  if(!track.arrivals)track.arrivals=Array(s.players.length).fill(null);
  track.arrivals[actor]=nextMissionSerial(d);
  // Positions never decrease. A tie cannot displace the player who arrived
  // first; a strict new high takes the existing one-point leadership award.
  if(track.leader==null||position>track.positions[track.leader])track.leader=actor;
  return true;
}
export function missionBreakdown(s,actor){
  const d=discoveryState(s);return Object.fromEntries(Object.entries(d?.missions??{}).map(([k,t])=>{
    const position=t.positions[actor],base=t.milestones[position],leader=t.leader===actor&&position>0;
    return [k,{position,base,leader,points:base+Number(leader)}];
  }));
}
export const missionPoints=(s,actor)=>Object.values(missionBreakdown(s,actor)).reduce((n,x)=>n+x.points,0);

function siteEntries(d){return Object.entries(d.sites??{});}
const siteCrews=site=>site.crews??[];
function searchAvailable(s,actor){
  const d=discoveryState(s),m=d?.movement,r=d?.rovers?.[m?.selected];
  return !!d?.missions?.recovery&&s.phase==="movement"&&m?.actor===actor&&!m.searchUsed&&
    (!m.selected||r?.finished||m.finished?.includes(m.selected))&&!r?.inTransit&&!r?.transit;
}
function deliveryAvailable(map,rover){
  const {topo,pub}=missionGeometry(map),vertices=pub.missionControl?.vertices??[];
  return !!topo.edge(rover.edge)?.ends.some(v=>vertices.includes(v));
}
function revealed(s,id){return tileById(s,id)?.resource!=="unknown"&&!!tileById(s,id);}
function validBenefit(site){
  return ["drive","exchange"].includes(site.benefit)||
    site.benefit==="intelligence"&&[4,5].includes(site.index);
}
export function missionActions(s,actor,map){
  const d=discoveryState(s);
  if(!d||s.phase!=="movement"||d.movement?.actor!==actor||d.pirate?.pending)return [];
  const out=[];
  if(searchAvailable(s,actor))out.push({type:"discoverySearch"});
  const r=selectedMissionRover(s,actor);
  if(!r)return out;
  const {topo}=missionGeometry(map);
  for(const [tile,site] of siteEntries(d)){
    if(!revealed(s,tile)||!touchesTile(topo,r.edge,tile))continue;
    if(site.kind==="pirate-outpost"&&d.missions?.liberation&&!site.captured&&siteCrews(site).length<3){
      for(const c of r.cargo.filter(c=>c.kind==="crew"))out.push({type:"discoveryDeployCrew",rover:r.id,cargo:c.id,tile});
    }else if(site.kind==="mint"&&d.missions?.liberation&&cargoSize(r)<2){
      for(const c of siteCrews(site).filter(c=>c.owner===actor))out.push({type:"discoveryRecoverCrew",rover:r.id,cargo:c.id,tile});
    }else if(site.kind==="meteorite-field"&&d.missions?.recovery&&site.meteorite&&cargoSize(r)===0){
      out.push({type:"discoveryCollectMeteorite",rover:r.id,tile});
    }else if(site.kind==="research-station"&&d.missions?.innovation&&validBenefit(site)&&
      d.prototypeSupply>0&&!siteCrews(site).some(c=>c.owner===actor)&&
      !siteEntries(d).some(([other,t])=>other!==tile&&t.kind==="research-station"&&t.region===site.region&&t.benefit===site.benefit&&siteCrews(t).some(c=>c.owner===actor))){
      for(const c of r.cargo.filter(c=>c.kind==="crew"))out.push({type:"discoveryAssignCrew",rover:r.id,cargo:c.id,tile});
    }
  }
  if(deliveryAvailable(map,r))for(const c of r.cargo){
    if(c.kind==="meteorite"&&d.missions?.recovery||c.kind==="prototype"&&d.missions?.innovation)
      out.push({type:"discoveryDeliverCargo",rover:r.id,cargo:c.id});
  }
  return out;
}
function search(s,draw){
  const d=discoveryState(s),die=draw(6)+1;
  d.movement.searchUsed=true;
  const found=siteEntries(d).find(([tile,site])=>
    site.kind==="meteorite-field"&&site.index===die&&revealed(s,tile));
  let spawned=null;
  if(found){
    const [tile,site]=found;
    if(!site.meteorite&&d.pirate?.hex!==tile&&d.meteoriteSupply>0){
      site.meteorite=newCargo(d,"meteorite");d.meteoriteSupply--;spawned=tile;
    }
  }
  d.lastSearch={actor:d.movement.actor,die,tile:spawned,serial:nextMissionSerial(d)};
}
function unlockBenefit(s,actor,site){
  const d=discoveryState(s),b=d.benefits[actor];
  if(site.benefit==="drive"){
    b.drive++;
    for(const r of Object.values(d.rovers))if(r.owner===actor&&!r.finished&&!r.revealStopped&&
      !d.movement.finished?.includes(r.id)&&Number.isInteger(r.remaining))r.remaining++;
  }else if(site.benefit==="exchange")b.exchange++;
  else{
    requireRule([4,5].includes(site.index),"Invalid Pirate Intelligence face");
    if(!b.intelligence.includes(site.index))b.intelligence.push(site.index);
    b.intelligence.sort((a,b)=>a-b);
  }
}
export function missionStep(s,actor,a,map,draw){
  const d=discoveryState(s);
  requireMissionAction(missionActions(s,actor,map),a);
  if(a.type==="discoverySearch"){search(s,draw);return false;}
  const r=d.rovers[a.rover],site=d.sites[a.tile];
  if(a.type==="discoveryDeployCrew"){
    const c=removeCargo(r,a.cargo,"crew");(site.crews??=[]).push({id:c.id,owner:actor});
    if(site.crews.length===3)site.captureOrder=nextMissionSerial(d);
  }else if(a.type==="discoveryRecoverCrew"){
    const i=site.crews.findIndex(c=>c.id===a.cargo&&c.owner===actor);
    requireRule(i>=0,"No owned Crew to recover");
    const [c]=site.crews.splice(i,1);r.cargo.push({id:c.id,kind:"crew"});
  }else if(a.type==="discoveryCollectMeteorite"){
    r.cargo.push(site.meteorite);site.meteorite=null;
  }else if(a.type==="discoveryAssignCrew"){
    const c=removeCargo(r,a.cargo,"crew");(site.crews??=[]).push({id:c.id,owner:actor});
    requireRule(d.prototypeSupply>0,"No Prototype entitlement remaining");
    d.prototypeSupply--;r.cargo.push(newCargo(d,"prototype"));unlockBenefit(s,actor,site);
  }else if(a.type==="discoveryDeliverCargo"){
    const c=removeCargo(r,a.cargo);
    if(c.kind==="meteorite"){d.meteoriteSupply++;advanceMission(s,"recovery",actor);}
    else{requireRule(c.kind==="prototype","Invalid mission cargo");d.prototypeDelivered=(d.prototypeDelivered??0)+1;advanceMission(s,"innovation",actor);}
  }else throw Error("Unsupported Discovery mission action");
  return false;
}
function heroRoll(participants,crew,draw){
  if(participants.length===1)return {hero:participants[0],rolls:[]};
  let pending=[...participants],round=0;const rolls=[];
  while(true){
    let dice;
    if(round<64)dice=pending.map(()=>draw(6)+1);
    else{
      // No unbounded loop for a pathological deterministic source. Sampling
      // from decisive outcomes is equivalent to conditioning the next dice
      // round on actually breaking the tie, and records real faces.
      const possibilities=[];
      const build=faces=>{
        if(faces.length===pending.length){
          const top=Math.max(...faces);if(faces.filter(x=>x===top).length===1)possibilities.push(faces);return;
        }
        for(let die=1;die<=6;die++)build([...faces,die]);
      };
      build([]);dice=possibilities[draw(possibilities.length)];
    }
    const results=pending.map((actor,i)=>({actor,die:dice[i],crew:crew[actor],total:dice[i]+crew[actor]}));
    rolls.push(...results);
    const max=Math.max(...results.map(x=>x.total)),best=results.filter(x=>x.total===max),
      most=Math.max(...best.map(x=>x.crew));
    pending=best.filter(x=>x.crew===most).map(x=>x.actor);
    if(pending.length===1)return {hero:pending[0],rolls};
    round++;
  }
}
export function endMissionMovement(s,actor,draw){
  const d=discoveryState(s);
  if(!d?.missions?.liberation)return false;
  requireRule(s.phase==="movement"&&d.movement.actor===actor&&!d.pirate?.pending,"Not the active Discovery movement");
  const pending=siteEntries(d).filter(([,site])=>site.kind==="pirate-outpost"&&!site.captured&&siteCrews(site).length===3)
    .sort((a,b)=>(a[1].captureOrder??0)-(b[1].captureOrder??0));
  d.lastCaptures=[];
  for(const [tile,site] of pending){
    const land=tileById(s,tile);
    requireRule(!!land&&Number.isInteger(site.number)&&site.number>=2&&site.number<=12&&site.number!==7,"Invalid captured Mint");
    const crew={};for(const c of site.crews)crew[c.owner]=(crew[c.owner]??0)+1;
    const participants=s.players.map((_,i)=>(actor+i)%s.players.length).filter(id=>crew[id]>0);
    for(const id of participants){d.credits[id]+=2;advanceMission(s,"liberation",id);}
    const {hero,rolls}=heroRoll(participants,crew,draw);
    advanceMission(s,"liberation",hero);
    const returned=site.crews.findIndex(c=>c.owner===hero);
    requireRule(returned>=0,"Missing hero Crew");site.crews.splice(returned,1);
    land.resource="mint";land.number=site.number;site.kind="mint";site.captured=true;
    delete site.captureOrder;
    d.lastCaptures.push({tile,participants,hero,rolls,serial:nextMissionSerial(d)});
  }
  // Capture resolution itself never advances the turn. The engine checks
  // winner and selects primary/secondary only after all committed captures.
  return false;
}
export function missionProduction(s,total,map){
  const d=discoveryState(s),payout=Array(s.players.length).fill(0);
  if(!d?.missions?.liberation||total===7)return payout;
  const {topo}=missionGeometry(map);
  for(const [tile,site] of siteEntries(d))if(site.kind==="mint"&&site.captured&&tileById(s,tile)?.number===total){
    for(const v of topo.tile(tile).corners){
      const owner=s.buildings?.[v]?.owner??d.depots?.[v]?.owner;
      if(Number.isInteger(owner))payout[owner]+=2;
    }
  }
  return payout;
}
