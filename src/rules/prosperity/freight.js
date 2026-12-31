import {RULES5,caps5} from '../../prosperity-profiles.js';
import {prosperityMap} from '../../prosperity-maps.js';
import {beginPhases,currentPhase,completePhase} from './phases.js';
import {credits,changeCredits} from './credits.js';
import {ledgerFor} from '../../profiles.js';
import {count,requireRule} from '../world.js';
const rule=RULES5.freight,map=s=>prosperityMap(s.config,s.layout),state=s=>s.scenario.freight;
const hauler=(s,id)=>state(s).haulers[id];
const facilityAt=(s,v)=>Object.entries(map(s).public.facilitySites).find(([id,f])=>f.center===v);
const destination=cargo=>Object.entries(rule.incoming).find(([k,x])=>x.includes(cargo))?.[0]??null;
export const freightPoints=(s,id)=>s.scenario?.freight?hauler(s,id).delivered.length+Number(hauler(s,id).level===5):0;
export function freightStart(s,id,vertex){hauler(s,id).position=vertex;}
function edgeCost(s,id,e){
 const owner=s.roads[e.id]??s.rovers[e.id],obstacle=state(s).obstacles.some(x=>x.edge===e.id);
 if(!caps5(s).rovers&&e.tiles.every(t=>s.tiles.find(x=>x.id===t).resource==='open'))return null;
 return {mp:(owner===undefined?rule.emptyMP:rule.roadMP)+(obstacle?rule.obstacleMP:0),toll:owner!==undefined&&owner!==id?rule.toll:0,owner};
}
export function freightPaths(s,id){
 const h=hauler(s,id),m=map(s),g=m.graph;if(!h.position||h.movement<=0)return [];
 // Bounded Pareto traversal: a route is distinct when its MP and aggregate
 // toll differ. Keep the first stable route for each cost pair.
 const q=[{to:h.position,mp:0,toll:0,path:[],seen:[h.position]}],best=new Map(),out=[];
 for(let cursor=0;cursor<q.length;cursor++){
  const at=q[cursor];
  if(at.to!==h.position&&facilityAt(s,at.to))continue;
  for(const edge of g.incident[at.to]){
    const e=g.edges[edge],to=e.ends.find(v=>v!==at.to);
    if(at.seen.includes(to))continue;
    const d=edgeCost(s,id,e);if(!d)continue;
    const mp=at.mp+d.mp,toll=at.toll+d.toll;if(mp>h.movement||toll>credits(s,id))continue;
    const list=best.get(to)??[];
    if(list.some(x=>x.mp<=mp&&x.toll<=toll))continue;
    const v={to,mp,toll,path:[...at.path,edge],seen:[...at.seen,to]};
    best.set(to,[...list.filter(x=>!(mp<=x.mp&&toll<=x.toll)),v]);q.push(v);
  }
 }
 for(const paths of best.values())for(const p of paths)out.push({to:p.to,mp:p.mp,toll:p.toll,path:p.path.join('|')});
 return out;
}
function freightChoices(s,id,flow){
 const h=hauler(s,id),out=[];
 const attach=(type,options)=>options.map(a=>({type,phaseId:flow.id,...a}));
 if(h.arrived)return [{type:'freightFinish',phaseId:flow.id}];
 if(h.chasePending!==undefined)return attach('freightRelocateObstacle',obstacleTargets(s,h.chasePending).map(edge=>({edge})));
 out.push(...attach('freightMove',freightPaths(s,id)));
 if(!h.foodUsed&&s.players[id].hand.F>0)out.push({type:'freightFood',phaseId:flow.id});
 if(h.level>=2)for(const o of state(s).obstacles){
   if(!h.attempted.includes(o.id)&&map(s).graph.edges[o.edge].ends.includes(h.position)&&obstacleTargets(s,o.id).length)out.push({type:'freightChase',phaseId:flow.id,obstacle:o.id});
 }
 out.push({type:'freightFinish',phaseId:flow.id});return out;
}
function obstacleTargets(s,obstacle){
 const z=state(s),g=map(s).graph;
 return Object.values(g.edges).filter(e=>!e.spoke&&!z.obstacles.some(o=>o.edge===e.id)&&
  (caps5(s).rovers||e.tiles.some(t=>s.tiles.find(x=>x.id===t).resource!=='open'))).map(e=>e.id);
}
function moveObstacleChoices(s,id,flow){
 const out=[];
 for(const o of state(s).obstacles)if(flow.payload?.obstacle===undefined||flow.payload.obstacle===o.id)for(const edge of obstacleTargets(s,o.id)){
  let victim=s.roads[edge]??s.rovers[edge]??null;
  if(victim===id||victim!==null&&!count(s.players[victim].hand))victim=null;
  out.push({type:'freightObstacle',phaseId:flow.id,obstacle:o.id,edge,victim});
 }
 const eligible=out.filter(a=>a.victim!==null);
 if(s.config.fair&&eligible.length){const min=Math.min(...eligible.map(a=>s.players[a.victim].losses));return eligible.filter(a=>s.players[a.victim].losses===min);}
 return out;
}
export function freightActions(s,id){
 const flow=currentPhase(s.prosperityFlow);
 if(s.phase==='prosperity'){
  if(!flow||flow.actor!==id)return [];
  if(flow.kind==='freight-move')return freightChoices(s,id,flow);
  if(flow.kind==='freight-place-obstacle')return moveObstacleChoices(s,id,flow);
  return [];
 }
 if(s.phase!=='action'||id!==s.active)return [];
 const h=hauler(s,id),p=s.players[id],out=[],cost=rule.upgradeCosts[h.level-1];
 if(cost&&Object.entries(cost).every(([k,n])=>p.hand[k]>=n))out.push({type:'freightUpgrade'});
 if(!s.used&&p.cards.some(c=>c.kind==='doubleShift'&&c.turn<s.turn))out.push({type:'doubleShift'});
 if(caps5(s).progress)for(const [vertex,g] of Object.entries(s.units??{}))if(g.owner===id&&g.ready&&g.activated!==s.turn)
  for(const o of state(s).obstacles)if(map(s).graph.edges[o.edge].ends.includes(vertex)&&obstacleTargets(s,o.id).length)out.push({type:'freightGuardianChase',vertex,obstacle:o.id});
 return out;
}
function queue(s,id,kind,resume,payload=null){
 s.prosperityFlow=beginPhases(s.prosperityFlow,s.players.length,id,s.turn,resume,[{actor:id,kind,payload}]);s.phase='prosperity';
}
export function beginFreightEnd(s,id){
 const h=hauler(s,id);if(!h.position)return false;
 h.movement=rule.movement[h.level-1];h.foodUsed=false;h.arrived=false;h.attempted=[];delete h.chasePending;
 queue(s,id,'freight-move','end');return true;
}
export function beginFreightObstacle(s,id,resume='action',payload=null){
 queue(s,id,'freight-place-obstacle',resume,payload);
 if(!moveObstacleChoices(s,id,currentPhase(s.prosperityFlow)).length){s.prosperityFlow={serial:s.prosperityFlow.serial,queue:[],resume:null};s.phase=resume;return false;}
 return true;
}
function deliver(s,id,facility){
 const h=hauler(s,id),type=facility.type;
 if(h.cargo&&rule.incoming[type].includes(h.cargo.cargo)){
   h.delivered.push(h.cargo);h.cargo=null;changeCredits(s,id,rule.payout[h.level-1]);
 }
 if(!h.cargo){h.cargo=state(s).pools[type].pop()??null;}
 h.movement=0;h.arrived=true;
}
function takeRandom(s,id,victim,draw){
 if(victim===null)return;const other=s.players[victim];let n=draw(count(other.hand));
 const k=ledgerFor(s.config).keys.find(k=>(n-=other.hand[k])<0);other.hand[k]--;s.players[id].hand[k]++;other.losses++;
}
export function freightStep(s,id,a,draw){
 const h=hauler(s,id),p=s.players[id],z=state(s);
 if(a.type==='freightUpgrade'){for(const [k,n] of Object.entries(rule.upgradeCosts[h.level-1])){p.hand[k]-=n;s.bank[k]+=n;}h.level++;return false;}
 if(a.type==='doubleShift'){const i=p.cards.findIndex(c=>c.kind==='doubleShift'&&c.turn<s.turn);requireRule(i>=0,'Missing Double Shift');p.cards.splice(i,1);p.played.push('doubleShift');s.used=true;h.extraMove=true;return false;}
 if(a.type==='freightGuardianChase'){s.units[a.vertex].ready=false;beginFreightObstacle(s,id,'action',{obstacle:a.obstacle});return false;}
 if(a.type==='freightFood'){p.hand.F--;s.bank.F++;h.foodUsed=true;h.movement+=rule.foodBoost;return false;}
 if(a.type==='freightMove'){
   const g=map(s).graph;let at=h.position;
   for(const edge of a.path.split('|')){
      const e=g.edges[edge],cost=edgeCost(s,id,e);requireRule(e.ends.includes(at)&&cost.mp<=h.movement&&cost.toll<=credits(s,id),'Illegal freight path');
      h.movement-=cost.mp;if(cost.toll){changeCredits(s,id,-cost.toll);changeCredits(s,cost.owner,cost.toll);}at=e.ends.find(v=>v!==at);
   }
   h.position=at;const f=facilityAt(s,at);if(f)deliver(s,id,f[1]);return false;
 }
 if(a.type==='freightChase'){
   h.attempted.push(a.obstacle);
   if(draw(6)+1>=rule.chaseMin[h.level-1])h.chasePending=a.obstacle;
   return false;
 }
 if(a.type==='freightRelocateObstacle'){z.obstacles.find(o=>o.id===h.chasePending).edge=a.edge;delete h.chasePending;return false;}
 if(a.type==='freightFinish'&&h.extraMove){h.extraMove=false;h.arrived=false;h.movement=rule.movement[h.level-1];return false;}
 const result=completePhase(s.prosperityFlow,id,s.turn,a.phaseId,JSON.stringify(a),()=>freightActions(s,id).map(c=>JSON.stringify(c)));
 s.prosperityFlow=result.flow;
 if(a.type==='freightObstacle'){
   z.obstacles.find(o=>o.id===a.obstacle).edge=a.edge;takeRandom(s,id,a.victim,draw);s.phase=result.resume.phase;delete s.resume;return false;
 }
 if(a.type==='freightFinish'){h.movement=0;s.phase='action';return true;}
 throw Error('Invalid Freight action');
}
export function freightView(s){
 return {haulers:state(s).haulers.map(h=>({owner:h.owner,position:h.position,level:h.level,movement:h.movement,
  cargo:h.cargo?.cargo??null,destination:h.cargo?destination(h.cargo.cargo):null,delivered:h.delivered.length,deliveryReward:rule.payout[h.level-1],nextUpgrade:rule.upgradeCosts[h.level-1]??null})),
  obstacles:structuredClone(state(s).obstacles)};
}
