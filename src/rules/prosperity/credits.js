import {RULES5,caps5} from '../../prosperity-profiles.js';
import {prosperityMap} from '../../prosperity-maps.js';
import {ledgerFor} from '../../profiles.js';
import {types,requireRule} from '../world.js';
export const credits=(s,id)=>s.version===6?(s.discovery?.credits[id]??0):s.scenario?.credits?.balances[id]??0;
export function changeCredits(s,id,delta){
 const x=s.version===6?{balances:s.discovery.credits}:s.scenario.credits;
 requireRule(Number.isSafeInteger(delta)&&Number.isInteger(id)&&id>=0&&id<x.balances.length&&Number.isSafeInteger(x.balances[id]+delta)&&x.balances[id]+delta>=0,'Invalid Credits balance');
 x.balances[id]+=delta;
}
export function wealthStatus(s,id){
 if(!caps5(s)?.wealth)return null;
 const b=s.scenario.credits.balances,n=b[id];
 if(n===Math.min(...b))return 'Poor';
 if(n===Math.max(...b)&&b.filter(v=>v===n).length===1)return 'Rich';
 return null;
}
export const wealthPoints=(s,id)=>wealthStatus(s,id)==='Rich'?1:wealthStatus(s,id)==='Poor'?-2:0;
export const creditView=s=>({balances:[...s.scenario.credits.balances],wealth:s.players.map(p=>wealthStatus(s,p.id))});
const map=s=>prosperityMap(s.config,s.layout);
const canyonTiles=s=>new Set(map(s).public.canyonPaths.flat());
const adjacent=(s,vertex)=>map(s).graph.vertices[vertex]?.tiles.some(id=>canyonTiles(s).has(id));
export function canyonAward(s,id,a,oldPhase){
 if(!s.scenario.canyons)return;
 const r=RULES5.credits,g=map(s).graph,tiles=canyonTiles(s);
 if(a.type==='habitat'||a.type==='base'&&oldPhase==='initialHabitat'&&caps5(s).progress){
  if(adjacent(s,a.vertex))changeCredits(s,id,r.buildHabitat);
 }
 if(a.type==='road'||a.type==='sampleRedeem'&&a.reward==='road'){
  if(g.edges[a.edge].tiles.some(t=>tiles.has(t)))changeCredits(s,id,r.buildRoad);
 }
}
export function creditActions(s,id){
 if(s.phase!=='action'||s.active!==id||!s.scenario.credits)return [];
 const x=s.scenario.credits,p=s.players[id],g=map(s).graph,out=[];
 if(x.balances[id]>=2&&x.purchases[id]<RULES5.credits.buyLimit)
  for(const resource of types.filter(k=>s.bank[k]>0))out.push({type:'creditBuy',resource});
 const access=s.stations.filter(port=>g.edges[port.edge].ends.some(v=>s.buildings[v]?.owner===id));
 for(const resource of ledgerFor(s.config).keys){
  const rates=new Set([4]);
  for(const port of access){if(port.resource==='any')rates.add(3);else if(port.resource===resource)rates.add(2);}
  if(p.tracks?.commerce>=3&&!types.includes(resource)||p.tradeContract===resource||s.envoy?.owner===id&&s.envoy.resource===resource)rates.add(2);
  for(const rate of rates)if(p.hand[resource]>=rate)out.push({type:'creditExchange',resource,rate});
 }
 if(s.scenario.canyons&&Object.values(s.scenario.canyons.bridges).filter(x=>x===id).length<RULES5.credits.bridgeInventory&&
  Object.entries(RULES5.credits.bridgeCost).every(([k,n])=>p.hand[k]>=n)){
   for(const edge of map(s).public.bridgeSites){
    const e=g.edges[edge];
    if(s.roads[edge]!==undefined||s.rovers[edge]!==undefined||e.tiles.some(t=>(s.scenario.invasion?.occupation[t]??0)>=3))continue;
    if(e.ends.some(v=>s.buildings[v]?s.buildings[v].owner===id:s.units?.[v]?s.units[v].owner===id:g.incident[v].some(k=>s.roads[k]===id)))out.push({type:'bridge',edge});
   }
 }
 return out;
}
export function creditStep(s,id,a){
 const p=s.players[id],x=s.scenario.credits,r=RULES5.credits;
 if(a.type==='creditBuy'){
  changeCredits(s,id,-r.buyCost);s.bank[a.resource]--;p.hand[a.resource]++;x.purchases[id]++;
 }else if(a.type==='creditExchange'){
  p.hand[a.resource]-=a.rate;s.bank[a.resource]+=a.rate;changeCredits(s,id,1);
 }else if(a.type==='bridge'){
  for(const [k,n] of Object.entries(r.bridgeCost)){p.hand[k]-=n;s.bank[k]+=n;}
  s.scenario.canyons.bridges[a.edge]=id;s.roads[a.edge]=id;changeCredits(s,id,r.buildBridge);
 }else throw Error('Invalid credit action');
}
export function resetCreditTurn(s,id){if(s.scenario.credits)s.scenario.credits.purchases[id]=0;}
