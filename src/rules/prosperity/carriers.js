import {prosperityMap} from '../../prosperity-maps.js';
import {beginPhases,currentPhase,completePhase} from './phases.js';
import {requireRule} from '../world.js';
const map=s=>prosperityMap(s.config,s.layout);
const state=s=>s.scenario.carriers;
export function collectCarrier(s,action,previousPhase){
 const x=state(s);
 if(previousPhase==='action'&&['habitat','base'].includes(action.type)&&x.supply>0)x.collected=true;
}
export function carrierEdges(s){
 const x=state(s),m=map(s),g=m.graph;
 if(!x.supply)return [];
 const used=new Set(x.pieces.map(p=>p.edge)),froms=new Set(x.pieces.map(p=>p.from)),heads=new Set(x.pieces.map(p=>p.to).filter(v=>!froms.has(v)));
 const choices=[];
 const add=(edge,from,to)=>{if(used.has(edge)||froms.has(from)||choices.some(c=>c.edge===edge&&c.from===from))return;
  // Direction is stable. A turn is an extension of one existing route, not
  // a new branch. Reject a cycle formed by joining a downstream route back.
  let v=to,seen=new Set([from]);
  while(v!==undefined){if(seen.has(v))return;seen.add(v);v=x.pieces.find(p=>p.from===v)?.to;}
  choices.push({edge,from,to});};
 for(const o of m.public.carrierOrigins)add(o.edge,o.from,o.to);
 for(const head of heads)for(const edge of g.incident[head])add(edge,head,g.edges[edge].ends.find(v=>v!==head));
 return choices;
}
const bidTotal=b=>b.oxygen+b.food;
const order=(s,id)=>s.players.map((_,i)=>(id+i)%s.players.length);
const key=o=>o.edge+'|'+o.from;
const choose=(s,id,resume,entries)=>{s.prosperityFlow=beginPhases(s.prosperityFlow,s.players.length,id,s.turn,resume,entries);s.phase='prosperity';};
export function beginCarrierRound(s,id){
 const x=state(s);
 if(!x.collected||!carrierEdges(s).length){x.collected=false;return false;}
 x.round={actor:id,bids:{},votes:{}};
 choose(s,id,'end',order(s,id).map(actor=>({actor,kind:'carrier-bid'})));
 return true;
}
export function carrierActions(s,id){
 const p=currentPhase(s.prosperityFlow);
 if(!p||p.actor!==id||!p.kind.startsWith('carrier-'))return [];
 if(p.kind==='carrier-bid'){
  const h=s.players[id].hand,out=[];
  for(let oxygen=0;oxygen<=h.O;oxygen++)for(let food=0;food<=h.F;food++)out.push({type:'carrierBid',phaseId:p.id,oxygen,food});
  return out;
 }
 return carrierEdges(s).map(c=>({type:p.kind==='carrier-vote'?'carrierVote':'carrierPlace',phaseId:p.id,edge:c.edge,from:c.from}));
}
function placed(s,choice){
 const x=state(s),p=carrierEdges(s).find(o=>o.edge===choice.edge&&o.from===choice.from);
 requireRule(!!p,'Invalid Carrier location');x.pieces.push({...p});x.supply--;x.round=null;x.collected=false;return true;
}
function uniqueMax(entries){if(!entries.length)return null;const max=Math.max(...entries.map(e=>e[1]));const winners=entries.filter(e=>e[1]===max);return winners.length===1?winners[0][0]:null;}
export function carrierStep(s,id,a){
 const x=state(s),round=x.round,step=currentPhase(s.prosperityFlow);
 requireRule(!!round,'No Carrier round');
 const data=({carrierBid:[a.oxygen,a.food],carrierVote:[a.edge,a.from],carrierPlace:[a.edge,a.from]})[a.type];
 const result=completePhase(s.prosperityFlow,id,s.turn,a.phaseId,data,()=>carrierActions(s,id).map(c=>c.type==='carrierBid'?[c.oxygen,c.food]:[c.edge,c.from]));
 s.prosperityFlow=result.flow;
 if(a.type==='carrierBid'){
  const p=s.players[id];p.hand.O-=a.oxygen;p.hand.F-=a.food;s.bank.O+=a.oxygen;s.bank.F+=a.food;
  round.bids[id]={oxygen:a.oxygen,food:a.food};
  if(!result.resume)return false;
  const bids=Object.entries(round.bids).map(([id,b])=>[Number(id),bidTotal(b)]),total=bids.reduce((n,b)=>n+b[1],0),leader=uniqueMax(bids);
  if(leader!==null&&bidTotal(round.bids[leader])>total/2){choose(s,round.actor,'end',[{kind:'carrier-place',actor:leader}]);return false;}
  const voters=order(s,round.actor).filter(i=>bidTotal(round.bids[i])>0);
  if(!voters.length){choose(s,round.actor,'end',[{kind:'carrier-place',actor:round.actor}]);return false;}
  choose(s,round.actor,'end',voters.map(actor=>({actor,kind:'carrier-vote'})));return false;
 }
 if(a.type==='carrierVote'){
  round.votes[id]={edge:a.edge,from:a.from};
  if(!result.resume)return false;
  const tally={};
  for(const [id,v] of Object.entries(round.votes))tally[key(v)]=(tally[key(v)]??0)+bidTotal(round.bids[id]);
  const winner=uniqueMax(Object.entries(tally));
  if(winner!==null){return placed(s,Object.values(round.votes).find(v=>key(v)===winner));}
  const leader=uniqueMax(Object.entries(round.bids).map(([id,b])=>[Number(id),bidTotal(b)]));
  choose(s,round.actor,'end',[{kind:'carrier-place',actor:leader??round.actor}]);return false;
 }
 if(a.type==='carrierPlace'){return placed(s,a);}
 throw Error('Unsupported Carrier action');
}
export const carrierWeight=(s,edge)=>s.scenario?.carriers?.pieces.some(p=>p.edge===edge)?2:1;
export function carrierBuildingPoints(s,id,graph){
 const x=s.scenario?.carriers;if(!x)return 0;
 const edges=new Set(x.pieces.map(p=>p.edge));
 return Object.entries(s.buildings).filter(([v,b])=>b.owner===id&&graph.incident[v].filter(e=>edges.has(e)).length>=2).length;
}
export function carrierView(s){
 const x=state(s);return {pieces:structuredClone(x.pieces),supply:x.supply,round:x.round?structuredClone(x.round):null};
}
