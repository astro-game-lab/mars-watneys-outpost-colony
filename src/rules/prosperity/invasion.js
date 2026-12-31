import {RULES5,caps5} from '../../prosperity-profiles.js';
import {prosperityMap} from '../../prosperity-maps.js';
import {ledgerFor} from '../../profiles.js';
import {count,types,requireRule,shuffle} from '../world.js';
import {changeCredits} from './credits.js';
import {beginPhases,currentPhase,completePhase} from './phases.js';
const rule=RULES5.invasion,map=s=>prosperityMap(s.config,s.layout),x=s=>s.scenario.invasion;
const units=s=>x(s).guardians;
const roll=draw=>draw(6)+draw(6)+2;
const progressive=s=>caps5(s).progress;
export function invasionSupply(s){
 if(progressive(s))return Infinity;
 return rule.supply+(s.config.seats>4?rule.extension:0)-count(x(s).occupation)-count(x(s).captured);
}
export const conquered=(s,t)=>(s.scenario?.invasion?.occupation[t]??0)>=rule.maxPerHex;
export function conqueredBuilding(s,vertex,graph=map(s).graph){
 if(!s.scenario?.invasion||s.buildings[vertex]?.baseTrack)return false;
 const v=graph.vertices[vertex];return v?.tiles.length>0&&v.tiles.every(t=>conquered(s,t));
}
export const invasionPoints=(s,id)=>s.scenario?.invasion?Math.floor(x(s).captured[id]/(progressive(s)?3:2)):0;
function addInvader(s,id){
 if(!map(s).public.occupationSites.includes(id)||conquered(s,id)||invasionSupply(s)<=0)return false;
 x(s).occupation[id]=(x(s).occupation[id]??0)+1;if(conquered(s,id)&&s.envoy?.tile===id)s.envoy=null;return true;
}
export function captureInvader(s,actor,id){removeInvader(s,id);x(s).captured[actor]++;}
function removeInvader(s,id){
 requireRule((x(s).occupation[id]??0)>0,'No Marauder on hex');
 if(--x(s).occupation[id]===0)delete x(s).occupation[id];
}
export function invasionRoll(s,total){if(total===7)return;for(const t of s.tiles)if(t.number===total)addInvader(s,t.id);}
export function invasionAfterBuild(s,a,previousPhase,draw){
 if(previousPhase!=='action')return;
 if(a.type==='habitat'||a.type==='base'){
  const seen=new Set();
  for(let i=0;i<3&&invasionSupply(s)>0;i++){
   // Conditional roll distribution is the same as re-rolling 7 and previous
   // results, with a bounded deterministic recorded random draw.
   const choices=Array.from({length:36},(_,j)=>Math.floor(j/6)+j%6+2).filter(n=>n!==7&&!seen.has(n));
   const n=choices[draw(choices.length)];seen.add(n);invasionRoll(s,n);
  }
 }else if(a.type==='develop'&&progressive(s))invasionRoll(s,roll(draw));
}
function postEdges(s){const m=map(s);return new Set(m.public.guardianPosts.flatMap(id=>m.graph.tiles.find(t=>t.id===id).sides));}
function stock(s,id,rank=1){const owned=Object.values(units(s)).filter(g=>g.owner===id);return progressive(s)?2-owned.filter(g=>g.rank===rank).length:rule.guardians-owned.length;}
const queue=(s,id,resume,entries)=>{s.prosperityFlow=beginPhases(s.prosperityFlow,s.players.length,id,s.turn,resume,entries);s.phase='prosperity';};
const done=(s,result)=>{s.prosperityFlow=result.flow;if(result.resume)s.phase=result.resume.phase;};
function repayDeck(s,draw){if(!s.deck.length&&x(s).deckDiscard.length)s.deck=shuffle(x(s).deckDiscard.splice(0),draw);}
export function invasionBuy(s,id,draw){
 const z=x(s);
 let card=s.deck.pop();z.deckDiscard.push(card);
 if(card==='capture'&&!Object.keys(z.occupation).length){
   // Capture is redrawn if there is no occupying unit. Bound retries by
   // available cards and prefer a non-Capture after the first discard.
   repayDeck(s,draw);
   for(let i=0;i<s.deck.length&&card==='capture';i++){card=s.deck.pop();z.deckDiscard.push(card);}
 }
 if(card==='capture'&&Object.keys(z.occupation).length)queue(s,id,'action',[{kind:'invasion-capture',actor:id}]);
 else if(['deployment','rapidDeployment'].includes(card)&&stock(s,id)>0){
   const g=map(s).graph;const valid=(card==='deployment'?[...postEdges(s)]:Object.keys(g.edges)).filter(e=>!units(s)[e]);
   if(valid.length)queue(s,id,'action',[{kind:'invasion-deploy',actor:id,payload:{rapid:card==='rapidDeployment'}}]);
 }else if(card==='betrayal'){
   changeCredits(s,id,2);z.relocate={sources:[],targets:[]};
   if(relocations(s).length)queue(s,id,'action',[{kind:'invasion-relocate',actor:id}]);
 }
 repayDeck(s,draw);
}
function relocations(s){
 const z=x(s),r=z.relocate??{sources:[],targets:[]},sites=map(s).public.occupationSites;
 const from=Object.keys(z.occupation).filter(t=>!r.sources.includes(t));
 if(from.length<2-r.targets.length&&invasionSupply(s)>0)from.push('reserve');
 return from.flatMap(src=>sites.filter(t=>!r.targets.includes(t)&&t!==src&&!conquered(s,t)).map(tile=>({from:src,tile})));
}
export function directTargets(s,id){
 let out=s.players.filter(p=>p.id!==id&&count(p.hand)>0);
 if(s.config.fair&&out.length){let min=Math.min(...out.map(p=>p.losses));out=out.filter(p=>p.losses===min);}
 return out.map(p=>({victim:p.id}));
}
export function beginDirectTheft(s,id){
 if(!directTargets(s,id).length)return false;
 queue(s,id,'action',[{kind:'direct-theft',actor:id}]);return true;
}
export function directTheft(s,id,victim,draw){
 let other=s.players[victim],n=draw(count(other.hand));
 const key=ledgerFor(s.config).keys.find(k=>(n-=other.hand[k])<0);
 other.hand[key]--;s.players[id].hand[key]++;other.losses++;
}
function edgeDestinations(s,from,max,unit,displace=false){
 const g=map(s).graph,post=postEdges(s),seen=new Set([from]),q=[[from,0]],out=[];
 for(const [edge,d] of q){if(d===max)continue;
  for(const v of g.edges[edge].ends)for(const e of g.incident[v]){
   if(seen.has(e))continue;seen.add(e);q.push([e,d+1]);
   const enemy=units(s)[e];if(!post.has(e)&&(!enemy||displace&&enemy.owner!==unit.owner&&enemy.rank<unit.rank))out.push(e);
  }
 }
 return out;
}
function movingActions(s,id){
 const z=x(s),p=s.players[id],post=postEdges(s),out=[];
 for(const [from,g] of Object.entries(units(s))){
  if(g.owner!==id||z.moved.includes(from))continue;
  const max=progressive(s)&&g.ready?5:3;
  for(const to of edgeDestinations(s,from,max,g))out.push({from,to,boost:false});
  if(progressive(s)&&g.ready)for(const to of edgeDestinations(s,from,3,g,true))if(units(s)[to])out.push({from,to,boost:false,displace:true});
  if(!progressive(s)&&p.hand.F>0)for(const to of edgeDestinations(s,from,5,g))if(!out.some(a=>a.from===from&&a.to===to))out.push({from,to,boost:true});
 }
 return out;
}
export function invasionActions(s,id){
 const z=x(s),p=s.players[id],flow=currentPhase(s.prosperityFlow);
 if(s.phase==='prosperity'){
  if(!flow||flow.actor!==id)return [];
  const attach=(type,options)=>options.map(a=>({type,phaseId:flow.id,...a}));
  if(flow.kind==='direct-theft')return attach('invasionTheft',directTargets(s,id));
  if(flow.kind==='invasion-capture')return attach('invasionCapture',Object.keys(z.occupation).map(tile=>({tile})));
  if(flow.kind==='invasion-deploy')return attach('invasionDeployCard',(flow.payload.rapid?Object.keys(map(s).graph.edges):[...postEdges(s)]).filter(e=>!units(s)[e]).map(edge=>({edge})));
  if(flow.kind==='invasion-relocate')return attach('invasionRelocate',relocations(s));
  if(flow.kind==='invasion-retreat'){const pending=z.retreat;const moves=edgeDestinations(s,pending.from,3,pending.unit);return attach('invasionRetreat',moves.length?moves.map(edge=>({edge})):[{edge:'supply'}]);}
  if(flow.kind==='invasion-move'){
   const moves=movingActions(s,id),must=[...postEdges(s)].some(e=>units(s)[e]?.owner===id&&moves.some(a=>a.from===e));
   return [...attach('invasionMove',moves),...(must?[]:attach('invasionFinish',[{}]))];
  }
  return [];
 }
 if(s.phase!=='action'||s.active!==id||!progressive(s))return [];
 const out=[];
 if(stock(s,id,1)>0&&p.hand.O&&p.hand.W)for(const edge of postEdges(s))if(!units(s)[edge])out.push({type:'invasionDeploy',edge});
 for(const [edge,g] of Object.entries(units(s)))if(g.owner===id){
  if(!g.ready&&p.hand.F)out.push({type:'invasionReady',edge});
  if(g.rank<3&&stock(s,id,g.rank+1)>0&&g.promoted!==s.turn&&(g.rank===1||p.tracks.security>=3)&&p.hand.O&&p.hand.W)out.push({type:'invasionPromote',edge});
 }
 return out;
}
function drawWinner(ids,draw){return ids[draw(ids.length)];} // equal highest dice with re-rolls is uniformly distributed
function orientation(g,edge){const [u,v]=edge.ends.map(id=>g.vertices[id]);if(u.x===v.x)return 0;return (u.x-v.x)*(u.y-v.y)>0?1:2;}
export function resolveBattles(s,draw){
 const z=x(s),m=map(s),g=m.graph,sites=m.public.occupationSites;
 // Source map is row-major; sort occupied coastal faces clockwise from the
 // indicated first number (4 small, 5 large) using their public coordinates.
 const center=g.tiles.reduce((a,t)=>[a[0]+t.x/g.tiles.length,a[1]+t.y/g.tiles.length],[0,0]);
 const angle=t=>(Math.atan2(t.y-center[1],t.x-center[0])+Math.PI*2)%(Math.PI*2);
 let ordered=sites.map(id=>g.tiles.find(t=>t.id===id)).sort((a,b)=>angle(a)-angle(b));
 const start=ordered.findIndex(t=>s.tiles.find(x=>x.id===t.id).number===(s.config.seats>4?5:4));if(start>0)ordered=[...ordered.slice(start),...ordered.slice(0,start)];
 for(const t of ordered){
  const n=z.occupation[t.id]??0;if(!n)continue;
  const defenders=t.sides.filter(e=>units(s)[e]&&(!progressive(s)||units(s)[e].ready)).map(edge=>({edge,...units(s)[edge]}));
  const strength=defenders.reduce((a,g)=>a+(progressive(s)?g.rank:1),0);
  if(strength<=n)continue;
  const amounts={};
  for(const d of defenders)amounts[d.owner]=(amounts[d.owner]??0)+(progressive(s)?d.rank:1);
  const ids=Object.keys(amounts).map(Number);
  let remaining=n;
  if(ids.length===1){z.captured[ids[0]]+=remaining;remaining=0;}
  else if(ids.length<=n){for(const id of ids){z.captured[id]++;remaining--;}
   while(remaining){const hi=Math.max(...ids.map(i=>amounts[i])),best=ids.filter(i=>amounts[i]===hi);z.captured[best.length===1?best[0]:drawWinner(best,draw)]++;remaining--;}
  }else{
   const candidates=[...ids];while(remaining){const winner=drawWinner(candidates,draw);z.captured[winner]++;candidates.splice(candidates.indexOf(winner),1);remaining--;}
   for(const id of candidates)changeCredits(s,id,rule.lossCredits);
  }
  delete z.occupation[t.id];
  const die=draw(6)+1,wanted=die===1||die===6?0:die===2||die===5?1:2;
  for(const d of defenders)if(orientation(g,g.edges[d.edge])===wanted){
    if(progressive(s)&&d.rank>1){let rank=d.rank-1;while(rank>0&&!stock(s,d.owner,rank))rank--;if(rank>0)units(s)[d.edge].rank=rank;else delete units(s)[d.edge];}
    else delete units(s)[d.edge];
    changeCredits(s,d.owner,rule.lossCredits);
  }
 }
}
export function beginInvasionEnd(s,id,draw){
 const z=x(s);z.moved=[];
 if(!Object.values(units(s)).some(g=>g.owner===id)){resolveBattles(s,draw);return false;}
 queue(s,id,'end',[{kind:'invasion-move',actor:id}]);return true;
}
export function invasionStep(s,id,a,draw){
 const z=x(s),p=s.players[id],pay=(bundle)=>{for(const [k,n] of Object.entries(bundle)){p.hand[k]-=n;s.bank[k]+=n;}};
 if(a.type==='invasionDeploy'){pay({O:1,W:1});units(s)[a.edge]={owner:id,rank:1,ready:false};return false;}
 if(a.type==='invasionReady'){pay({F:1});units(s)[a.edge].ready=true;return false;}
 if(a.type==='invasionPromote'){pay({O:1,W:1});units(s)[a.edge].rank++;units(s)[a.edge].promoted=s.turn;return false;}
 const flow=currentPhase(s.prosperityFlow);
 if(a.type==='invasionMove'){
   // Repeated legal sub-actions are bound to one end-phase token; completing
   // the phase once is the only way to advance the turn.
   const g=units(s)[a.from];if(a.boost)pay({F:1});
   if(a.displace){const displaced=units(s)[a.to];displaced.ready=false;z.retreat={from:a.to,unit:displaced};
    const flow=s.prosperityFlow;flow.queue.unshift({id:'prosperity-'+flow.serial++,kind:'invasion-retreat',actor:displaced.owner,turn:s.turn,payload:null});}
   delete units(s)[a.from];units(s)[a.to]=g;z.moved.push(a.to);g.ready=false;return false;
 }
 const choices=()=>invasionActions(s,id).map(c=>JSON.stringify(c));
 const result=completePhase(s.prosperityFlow,id,s.turn,a.phaseId,JSON.stringify(a),choices);done(s,result);
 switch(a.type){
 case 'invasionFinish':resolveBattles(s,draw);return true;
 case 'invasionTheft':directTheft(s,id,a.victim,draw);delete s.resume;break;
 case 'invasionCapture':captureInvader(s,id,a.tile);break;
 case 'invasionRetreat':if(a.edge!=='supply')units(s)[a.edge]=z.retreat.unit;delete z.retreat;break;
 case 'invasionDeployCard':units(s)[a.edge]={owner:id,rank:1,ready:false};break;
 case 'invasionRelocate':
  if(a.from!=='reserve')removeInvader(s,a.from);
  addInvader(s,a.tile);z.relocate.sources.push(a.from);z.relocate.targets.push(a.tile);
  if(z.relocate.targets.length<2&&relocations(s).length)queue(s,id,'action',[{kind:'invasion-relocate',actor:id}]);
  else delete z.relocate;break;
 default:throw Error('Unsupported invasion action');
 }
 return false;
}
export function invasionView(s){const z=x(s);return {occupation:{...z.occupation},guardians:structuredClone(z.guardians),captured:[...z.captured]};}
