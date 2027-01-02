import {RULES5,targetFor5} from '../../prosperity-profiles.js';
import {prosperityMap} from '../../prosperity-maps.js';
import {caps6,targetFor6} from '../../discovery-profiles.js';
import {map6,roverBuildChoices} from '../discovery/geometry.js';
import {placeRover} from '../discovery/movement.js';
import {count,types,shuffle,requireRule} from '../world.js';
import {beginPhases,currentPhase,completePhase} from './phases.js';
const rule=RULES5.survey;
const surveyMap=s=>caps6(s)?.samples?map6(s):prosperityMap(s.config,s.layout);
export const sampleCost=(s,reward)=>caps6(s)?.samples&&reward==='movement'?rule.rewards.development:rule.rewards[reward];
const hand=(s,id)=>s.scenario.survey.hands[id];
const fullPoints=(s,id)=>s.players[id].points+s.players[id].cards.filter(c=>c.kind==='point').length;
function drawToken(s,id,draw){
 const x=s.scenario.survey;
 if(!x.pool.length&&x.spent.length)x.pool=shuffle(x.spent.splice(0),draw);
 const t=x.pool.pop();
 if(!t)return false;
 if(t.value===0){x.contaminatedHolder=id;return true;}
 requireRule(hand(s,id).length<rule.max,'Sample cap exceeded');
 hand(s,id).push(t);return true;
}
export function surveyStarting(s,id,vertex,draw){
 const m=surveyMap(s),g=m.graph;
 if(m.public.surveySites.some(x=>x.vertices.includes(vertex))||m.public.surveyBasins.some(x=>g.vertices[vertex].tiles.includes(x.id)))drawToken(s,id,draw);
}
export function surveyProduction(s,total,draw){
 const x=s.scenario.survey,m=surveyMap(s),g=m.graph;
 const due=Array(s.players.length).fill(0);
 for(const site of m.public.surveySites.filter(t=>t.number===total))for(const v of site.vertices){
  const b=s.buildings[v];if(Number.isInteger(b?.owner))due[b.owner]+=b.kind==='base'?2:1;
 }
 for(const basin of m.public.surveyBasins.filter(t=>t.id!==s.pirate&&t.numbers.includes(total)))for(const v of g.tiles.find(t=>t.id===basin.id).corners){
  const b=s.buildings[v];if(Number.isInteger(b?.owner))due[b.owner]+=b.kind==='base'?2:1;
 }
 const queue=[];
 for(let i=0;i<s.players.length;i++){
  const actor=(s.active+i)%s.players.length;
  for(let j=0;j<due[actor];j++){
   if(!x.pool.length&&!x.spent.length)break;
   if(hand(s,actor).length===rule.max){
    if(x.replacedTurn[actor]!==s.turn)queue.push({kind:'survey-replace',actor});
    break;
   }
   if(!drawToken(s,actor,draw))break;
  }
 }
 if(queue.length){s.prosperityFlow=beginPhases(s.prosperityFlow,s.players.length,s.active,s.turn,'action',queue);s.phase='prosperity';return true;}
 return false;
}
export function surveyReplacementActions(s,id){
 const step=currentPhase(s.prosperityFlow);
 if(step?.kind!=='survey-replace'||step.actor!==id)return [];
 return [{type:'sampleReplace',phaseId:step.id,token:'pass'},...hand(s,id).map(t=>({type:'sampleReplace',phaseId:step.id,token:t.id}))];
}
export function replaceSample(s,id,a,draw){
 const result=completePhase(s.prosperityFlow,id,s.turn,a.phaseId,a.token,()=>surveyReplacementActions(s,id).map(c=>c.token));
 s.prosperityFlow=result.flow;s.scenario.survey.replacedTurn[id]=s.turn;
 if(a.token!=='pass'){
   const h=hand(s,id),i=h.findIndex(t=>t.id===a.token);requireRule(i>=0,'Invalid sample token');
   const x=s.scenario.survey;x.spent.push(h.splice(i,1)[0]);drawToken(s,id,draw);
 }
 if(result.resume)s.phase=result.resume.phase;
}
function paymentOptions(s,id,cost){
 const h=hand(s,id),out=[];
 for(let mask=1;mask<(1<<h.length);mask++){
   const chosen=h.filter((_,i)=>mask&(1<<i));
   const sum=chosen.reduce((a,t)=>a+t.value,0);
   if(sum>=cost)out.push(chosen.map(t=>t.id).sort().join(','));
 }
 return out;
}
function payment(s,id,pay,cost){
 const selected=pay.split(','),h=hand(s,id);const ids=new Set(selected);
 requireRule(selected.length===ids.size&&selected.every(k=>h.some(t=>t.id===k)),'Invalid sample payment');
 const tokens=h.filter(t=>ids.has(t.id));requireRule(tokens.reduce((a,t)=>a+t.value,0)>=cost,'Insufficient samples');
 s.scenario.survey.hands[id]=h.filter(t=>!ids.has(t.id));s.scenario.survey.spent.push(...tokens);
}
function targetPlayers(s,id){
 let candidates=s.players.filter(p=>p.id!==id&&count(p.hand)>0);
 if(s.config.fair&&candidates.length){const low=Math.min(...candidates.map(p=>p.losses));candidates=candidates.filter(p=>p.losses===low);}
 return candidates;
}
export function surveyActions(s,id,roadOptions){
 if(s.phase!=='action'||s.active!==id)return [];
 const result=[],add=(reward,targets)=>{
  for(const pay of paymentOptions(s,id,sampleCost(s,reward)))for(const t of targets)
    result.push({type:'sampleRedeem',reward,pay,...t});
 };
 if(!caps6(s)?.samples&&s.pirate!==null)add('removePirate',[{}]);
 add('takeResource',targetPlayers(s,id).map(p=>({victim:p.id})));
 add('supply',types.filter(k=>s.bank[k]>0).map(resource=>({resource})));
 add('road',roadOptions.filter(a=>a.type==='road').map(a=>({edge:a.edge})));
 if(caps6(s)?.samples){
  // A free expedition Rover is a physical new piece rather than a road link;
  // 7 Samples purchase one later, independent movement entitlement.
  add('road',roverBuildChoices(s,id).map(({vertex,edge})=>({vertex,edge})));
  add('movement',Object.values(s.discovery.rovers).filter(r=>r.owner===id&&!s.discovery.bonusRovers.includes(r.id)).map(r=>({rover:r.id})));
 }else if(s.deck.length)add('development',[{}]);
 if(s.scenario.survey.contaminatedHolder===id)
  for(const p of s.players)if(p.id!==id&&fullPoints(s,p.id)>=fullPoints(s,id))result.push({type:'transferContamination',victim:p.id});
 return result;
}
export function surveyStep(s,id,a,draw){
 const p=s.players[id];
 if(a.type==='transferContamination'){s.scenario.survey.contaminatedHolder=a.victim;return;}
 payment(s,id,a.pay,sampleCost(s,a.reward));
 switch(a.reward){
 case 'removePirate':s.pirate=null;break;
 case 'takeResource':{
  const victim=s.players[a.victim];let index=draw(count(victim.hand)),resource=types.find(k=>(index-=victim.hand[k])<0);victim.hand[resource]--;p.hand[resource]++;victim.losses++;break;
 }
 case 'supply':s.bank[a.resource]--;p.hand[a.resource]++;break;
 case 'road':
  if(caps6(s)?.samples&&a.vertex!==undefined){requireRule(roverBuildChoices(s,id).some(c=>c.vertex===a.vertex&&c.edge===a.edge),'Illegal Sample Rover site');placeRover(s,id,a.edge);}
  else s.roads[a.edge]=id;break;
 case 'movement':{
  requireRule(caps6(s)?.samples&&s.discovery.rovers[a.rover]?.owner===id&&!s.discovery.bonusRovers.includes(a.rover),'Invalid Sample movement entitlement');
  s.discovery.bonusRovers.push(a.rover);break;
 }
 case 'development':p.cards.push({kind:s.deck.pop(),turn:s.turn});break;
 default:throw Error('Invalid Sample reward');
 }
}
export function surveyView(s,viewer){
 const x=s.scenario.survey;
 return {contaminatedHolder:x.contaminatedHolder,winTargets:s.players.map(p=>caps6(s)?.samples?targetFor6(s,p.id):targetFor5(s,p.id)),
  ...(Number.isInteger(viewer)&&s.players[viewer]?{mySamples:structuredClone(x.hands[viewer])}:{})};
}
