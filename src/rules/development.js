import {credits,changeCredits} from "./prosperity/credits.js";
import {caps5} from "../prosperity-profiles.js";
import {prosperity} from "../prosperity-profiles.js";
import {invasionRoll,conqueredBuilding} from "./prosperity/invasion.js";
import {boardFor, count, types} from "./world.js";
import {v4Spec} from "../v4-profiles.js";
import {remoteVertex} from "./v4-pipeline.js";
import {encounterDefense} from "./v4-encounters.js";
import {downgrade} from "./units.js";
import {newDecisions, enqueue, answer, choiceView} from "./decisions.js";

export const tracks=Object.freeze({research:"electronics",commerce:"lifeSupport",security:"fuel"});
const paths=Object.keys(tracks);
const faces=[...paths,"marauder","marauder","marauder"];
const sites=(s,id)=>Object.keys(s.buildings).filter(v=>{
  const b=s.buildings[v];
  return b.owner===id && b.kind==="base"&&(!prosperity(s)||!s.scenario.invasion||!conqueredBuilding(s,v));
});
const openSites=(s,id)=>sites(s,id).filter(v=>!s.buildings[v].baseTrack);
const order=s=>s.players.map((_,i)=>(s.active+i)%s.players.length);

export function initializeDevelopment(s){
  s.claimsByTrack={};
  s.raid={position:0,arrivals:0};
  s.decisions=newDecisions(s.config);
  s.draws=[];
  for(const p of s.players){
    p.tracks=Object.fromEntries(paths.map(k=>[k,0]));
    p.defender=0;
  }
}

export function upgrades(s,p,discount=0){
  if(!sites(s,p.id).length)return [];
  const out=[];
  for(const track of paths){
    const level=p.tracks[track]+1;
    if(level>5 || p.hand[tracks[track]]<level-discount)continue;
    if(prosperity(s)&&s.scenario.invasion&&s.claimsByTrack[track]?.owner===p.id){const v=s.claimsByTrack[track].vertex;const b=s.buildings[v];if(b&&conqueredBuilding({...s,buildings:{...s.buildings,[v]:{...b,baseTrack:null}}},v))continue;}
    const claim=s.claimsByTrack[track];
    const action={type:"develop",track};
    if(level>=4 && !claim?.secured && (!claim || level===5 && claim.owner!==p.id)){
      for(const vertex of openSites(s,p.id))out.push({...action,vertex});
    }else out.push(action);
  }
  return out;
}

export function develop(s,p,{track,vertex},pay,discount=0){
  const level=p.tracks[track]+1;
  if(level-discount>0)pay({[tracks[track]]:level-discount});
  p.tracks[track]=level;
  const old=s.claimsByTrack[track];
  if(vertex!==undefined){
    if(old)delete s.buildings[old.vertex].baseTrack;
    s.buildings[vertex].baseTrack=track;
    s.claimsByTrack[track]={owner:p.id,vertex,secured:level===5};
  }else if(level===5 && old?.owner===p.id)old.secured=true;
}

function wait(s,requests,resume){
  if(!requests.length)return false;
  s.decisions=enqueue(s.decisions,resume,requests);
  s.phase="decision";
  return true;
}
export function event(s,draw){
  const face=faces[draw(6)];
  s.lastRoll.event=face;
  if(face!=="marauder"){
    for(const actor of order(s)){
      const level=s.players[actor].tracks[face];
      if(level && s.dice[1]<=level+1)s.draws.push({actor,track:face});
    }
    return false;
  }
  if(prosperity(s)&&s.scenario.invasion){invasionRoll(s,count(s.dice));return false;}
  if(++s.raid.position<7)return false;
  s.raid.position=0;
  s.raid.arrivals++;
  if([4,5].includes(s.version)){
    if(s.raid.arrivals===1){s.pirate=s.starts.land;s.travel=s.starts.travel;}
  }else if(s.version!==6&&s.pirate===null)s.pirate=s.tiles.find(t=>t.resource==="B").id;
  const force=s.players.map(()=>0);
  for(const [vertex,g] of Object.entries(s.units)){
    if(g.ready&&(s.version!==4||!remoteVertex(s,vertex)&&encounterDefense(s,vertex)))force[g.owner]+=g.rank;
    if(s.version!==4||encounterDefense(s,vertex))g.ready=false;
  }
  const attack=count(s.players.map(p=>sites(s,p.id).length)), defense=count(force);
  const report={attack,defense,force,defended:defense>=attack};
  s.lastRoll.raid=report;
  const requests=[];
  if(report.defended){
    const best=Math.max(...force);
    const leaders=order(s).filter(i=>best>0 && force[i]===best);
    if(leaders.length===1)s.players[leaders[0]].defender++;
    else for(const actor of leaders)requests.push({actor,kind:"track",targets:paths});
  }else{
    const eligible=order(s).filter(i=>openSites(s,i).length);
    const weakest=Math.min(...eligible.map(i=>force[i]));
    for(const actor of eligible)if(force[actor]===weakest){
      const targets=openSites(s,actor);
      if(caps5(s)?.canyons&&credits(s,actor)>=5)requests.push({actor,kind:"vertex",targets:[...targets,...targets.map(v=>"protect|"+v)]});
      else if(targets.length===1)downgrade(s,targets[0]);
      else requests.push({actor,kind:"vertex",targets});
    }
  }
  return wait(s,requests,"production");
}

const basics=s=>types.filter(k=>s.bank[k]>0);
export function fallback(s,before){
  const targets=basics(s);
  const requests=order(s).filter(i=>targets.length && s.players[i].tracks.research>=3 &&
    before[i]===count(s.players[i].hand)).map(actor=>({actor,kind:"resource",targets}));
  return wait(s,requests,"action");
}
function available(s,next){
  if(next.kind==="resource")return basics(s);
  if(next.kind==="vertex"){const v=openSites(s,next.actor);return caps5(s)?.canyons&&credits(s,next.actor)>=5?[...v,...v.map(x=>"protect|"+x)]:v;}
  return paths;
}
export function pendingActions(s,id){
  const next=choiceView(s.decisions,id);
  if(!next?.targets)return [];
  return available(s,next).filter(k=>next.targets.includes(k))
    .map(target=>({type:"choose",choiceId:next.id,target}));
}
export function resolve(s,p,c){
  const next=choiceView(s.decisions,p.id);
  const result=answer(s.decisions,p.id,c,available(s,next));
  s.decisions=result.state;
  if(next.kind==="resource"){
    s.bank[c.target]--;
    p.hand[c.target]++;
    if(!basics(s).length)s.decisions.pending=null;
  }else if(next.kind==="vertex"){if(caps5(s)?.canyons&&c.target.startsWith("protect|"))changeCredits(s,p.id,-5);else downgrade(s,c.target);}
  else s.draws.push({actor:p.id,track:c.target});
  if(s.decisions.pending)return;
  s.phase=result.resume??"action";
}
