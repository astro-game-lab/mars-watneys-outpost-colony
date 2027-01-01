// Read-only, projected seat view. All commands are taken from engine legal
// actions (apart from the already supported discard/trade bundle shapes).
import {geometry} from './rules/frontier.js';
import {costs,types,count} from './rules/world.js';
import {RULES5,prosperitySpec} from './prosperity-profiles.js';
const best=(xs,f)=>{let item,score=-Infinity;for(const x of xs){const n=f(x);if(n>score){item=x;score=n;}}return item;};
export function chooseProsperityBot(s,id,level,steps,random){
 const p=s.players[id],hand=p.hand,g=geometry(s),cap=prosperitySpec(s.config).capabilities,geo=s.prosperityGeometry;
 const easy=level==='Easy',hard=level==='Hard',actions=s.actions,all=t=>actions.filter(a=>a.type===t),first=t=>actions.find(a=>a.type===t);
 const pick=(xs,f)=>best(xs,x=>f(x)+(easy?random()*3:hard?random()*.01:random()*.2));
 const tiles=Object.fromEntries(s.tiles.map(t=>[t.id,t]));
 const site=v=>{
  if(!g.vertices[v]||geo.blockedVertices.includes(v))return -50;
  const adjacent=g.vertices[v].tiles.map(t=>tiles[t]);
  const production=adjacent.reduce((n,t)=>n+(t.number&&types.includes(t.resource)&&(s.invasion?.occupation[t.id]??0)<3?6-Math.abs(t.number-7):0),0);
  const diversity=new Set(adjacent.filter(t=>types.includes(t.resource)).map(t=>t.resource)).size;
  let bonus=0;
  if(cap.regionAwards&&s.phase!=='initialHabitat')bonus+=g.vertices[v].tiles.some(k=>{const r=g.tiles.find(t=>t.id===k).region;return !['.','X','?'].includes(r)&&!s.territories[id].home.includes(r)&&!s.territories[id].bonus.includes(r)})?10:0;
  if(cap.samples)bonus+=geo.surveySites.filter(x=>x.vertices.includes(v)).length*3+geo.surveyBasins.filter(x=>g.vertices[v].tiles.includes(x.id)).length*5;
  if(cap.canyons)bonus+=g.vertices[v].tiles.some(k=>geo.canyonPaths.flat().includes(k))?1.2:0;
  return production+diversity*1.5+bonus+(s.stations.some(t=>g.edges[t.edge].ends.includes(v))?2:0);
 };
 const open=v=>!s.buildings[v]&&!s.units?.[v]&&!geo.blockedVertices.includes(v)&&g.incident[v].every(e=>g.edges[e].ends.every(w=>!s.buildings[w]));
 const connections=v=>g.incident[v].filter(e=>s.roads[e]===id||s.rovers[e]===id).length;
 const routeValue=a=>Math.max(...g.edges[a.edge].ends.map(v=>s.buildings[v]?-50:site(v)+(open(v)?9:0)-connections(v)*6+
   (hard?Math.max(0,...g.incident[v].map(e=>g.edges[e].ends.find(w=>w!==v)).map(w=>open(w)?site(w)*.3:0)):0)))+(a.type==='bridge'?2:0);
 const cardCost=a=>a.pay.split(',').reduce((n,k)=>n+(s.survey?.mySamples.find(t=>t.id===k)?.value??0),0);
 const mandatory=s.prosperityPhase?.kind;
 if(s.phase==='prosperity'){
  if(mandatory==='survey-replace')return pick(actions,a=>a.token==='pass'?-9:-(s.survey.mySamples.find(t=>t.id===a.token)?.value??5));
  if(mandatory==='carrier-bid'){
   // Preserve building stock and avoid wasting most resources on a marginal vote.
   const desired=easy?0:Math.min(2,Math.max(0,hand.O-2)+Math.max(0,hand.F-2));
   return pick(actions,a=>-Math.abs(a.oxygen+a.food-desired)*10-Math.max(0,a.oxygen-Math.max(0,hand.O-2))*3-Math.max(0,a.food-Math.max(0,hand.F-2))*3);
  }
  if(mandatory==='carrier-vote'||mandatory==='carrier-place')return pick(actions,a=>g.edges[a.edge].ends.reduce((n,v)=>n+(s.buildings[v]?.owner===id?12:s.buildings[v]?-3:open(v)?site(v)*.25:0),0)+(s.roads[a.edge]===id||s.rovers[a.edge]===id?16:0));
  if(mandatory==='invasion-deploy')return pick(actions,a=>g.edges[a.edge].tiles.reduce((n,t)=>n+(s.invasion.occupation[t]??0),0));
  if(mandatory==='invasion-capture')return pick(actions,a=>(s.invasion.occupation[a.tile]??0)*2+g.tiles.find(t=>t.id===a.tile).corners.filter(v=>s.buildings[v]?.owner===id).length*5);
  if(mandatory==='invasion-relocate')return pick(actions,a=>g.tiles.find(t=>t.id===a.tile).corners.filter(v=>s.buildings[v]&&s.buildings[v].owner!==id).length*2-g.tiles.find(t=>t.id===a.tile).corners.filter(v=>s.buildings[v]?.owner===id).length*4);
  if(mandatory==='invasion-move'){
   const unitValue=e=>g.edges[e].tiles.reduce((n,t)=>{
     const occupied=s.invasion.occupation[t]??0;if(!occupied)return n;
     const around=g.tiles.find(x=>x.id===t).sides.filter(k=>s.invasion.guardians[k]?.owner===id).length;
     return n+occupied+around*3+(around>=occupied?9:0);
   },0);
   const move=pick(all('invasionMove'),a=>unitValue(a.to)-unitValue(a.from)-(a.boost?2:0));
   if(move&&(!first('invasionFinish')||unitValue(move.to)>unitValue(move.from)))return move;
   return first('invasionFinish')??move??actions[0];
  }
  if(mandatory==='direct-theft'||mandatory==='freight-place-obstacle')return pick(actions,a=>a.victim==null?0:s.players[a.victim].points+2);
  if(mandatory==='freight-move'){
   const h=s.freight.haulers[id],facilities=Object.values(geo.facilitySites);
   if(first('freightRelocateObstacle'))return pick(all('freightRelocateObstacle'),a=>g.edges[a.edge].ends.some(v=>v===h.position)?-20:0);
   // Graph distance estimated solely from public connections and obstacle/toll
   // costs. Prefer matching facility centers; never route through a different
   // facility as a shortcut within one movement action.
   const targets=facilities.filter(f=>h.destination?f.type===h.destination:f.center!==h.position).map(f=>f.center);
   const dist=Object.fromEntries(targets.map(v=>[v,0])),q=[...targets];
   for(let k=0;k<q.length;k++){const v=q[k],n=dist[v];for(const e of g.incident[v]){const edge=g.edges[e],w=edge.ends.find(t=>t!==v),owner=s.roads[e]??s.rovers[e];
     const d=n+(owner===undefined?2:1)+(s.freight.obstacles.some(o=>o.edge===e)?2:0)+((owner!==undefined&&owner!==id)?0.1:0);
     if(d<(dist[w]??Infinity)){dist[w]=d;q.push(w);}
   }}
   const moves=all('freightMove').filter(a=>!facilities.some(f=>f.center===a.to)||targets.includes(a.to));
   const move=pick(moves,a=>100*Number(targets.includes(a.to))-(dist[a.to]??100)-a.toll*.6-a.mp*.02);
   if(move&&(targets.includes(move.to)||(dist[move.to]??Infinity)<(dist[h.position]??Infinity)))return move;
   if(first('freightFood')&&h.movement<2&&(dist[h.position]??Infinity)<12)return first('freightFood');
   if(first('freightChase'))return first('freightChase');
   return first('freightFinish')??actions[0];
  }
  return actions[0];
 }
 if(s.phase==='start')return first('start');
 if(s.phase==='initialHabitat')return pick(actions,a=>site(a.vertex));
 if(['initialRoad','freeRoad'].includes(s.phase))return pick(actions,routeValue);
 if(s.phase==='discard'){
  const copy={...hand},pay={};for(let i=0;i<s.owed[id];i++){const k=best(Object.keys(copy).filter(k=>copy[k]>0),k=>copy[k]);copy[k]--;pay[k]=(pay[k]??0)+1;}
  return {type:'discard',pay};
 }
 if(s.phase==='trade'){
  if(s.active===id)return first('settle')??first('cancel');
  return Object.keys(s.offer.give).some(k=>!hand[k])&&first('accept')||first('reject');
 }
 if(s.phase==='pirate')return pick(actions,a=>a.tile==='frame'?0:(a.victim!==null?10:0)-(g.tiles.find(t=>t.id===a.tile)?.corners.some(v=>s.buildings[v]?.owner===id)?30:0));
 if(first('progressBundle')){let left=s.progressChoice.quantity,pay={};for(const [k,n] of Object.entries(hand))if(left&&n){pay[k]=Math.min(n,left);left-=pay[k];}return {...first('progressBundle'),pay};}
 if(s.phase==='progress')return actions.find(a=>a.target!=='done')??actions[0];
 if(s.phase==='decision'||s.phase==='retreat'||s.phase==='effect')return actions[0];
 if(s.phase==='roll')return first('roll')??actions[0];
 if(s.phase!=='action')return actions[0];
 if(steps>=27&&first('end'))return first('end');
 if(first('transferContamination'))return first('transferContamination');
 if(first('base'))return pick(all('base'),a=>site(a.vertex));
 if(first('habitat'))return pick(all('habitat'),a=>site(a.vertex));
 if(cap.progress){
  const force=Object.values(s.units??{}).filter(g=>g.owner===id),strength=force.filter(g=>g.ready).reduce((n,g)=>n+g.rank,0);
  const need=Math.max(1,Object.values(s.buildings).filter(b=>b.owner===id&&b.kind==='base').length);
  if(cap.raid&&s.raid.position>=5&&strength<need&&first('ready'))return first('ready');
  if(first('develop'))return pick(all('develop'),a=>a.vertex?100:p.tracks[a.track]);
  if(steps<12&&first('playProgress'))return first('playProgress');
  if(cap.invasion){
   const own=Object.values(s.invasion.guardians).filter(g=>g.owner===id);
   if(own.length<2&&first('invasionDeploy'))return first('invasionDeploy');
   if(first('invasionPromote'))return first('invasionPromote');
   if(first('invasionReady'))return first('invasionReady');
  }else if(strength<need){
   if(first('ready'))return first('ready');
   if(force.length<Math.min(3,need)&&first('deploy'))return first('deploy');
   if(first('promote'))return first('promote');
  }
 }
 if(first('freightUpgrade'))return first('freightUpgrade');
 if(first('doubleShift'))return first('doubleShift');
 if(first('freightGuardianChase'))return first('freightGuardianChase');
 for(const k of ['guardian','roads','plenty','monopoly'])if(first(k))return first(k);
 const own=Object.values(s.buildings).filter(b=>b.owner===id),n=Object.values(s.roads).concat(Object.values(s.rovers)).filter(owner=>owner===id).length;
 const routes=actions.filter(a=>['road','rover','bridge'].includes(a.type));
 const ready=Object.keys(g.vertices).some(v=>open(v)&&connections(v));
 let desired=own.some(b=>b.kind==='habitat')&&p.inventory.base?costs.base:!ready&&p.inventory.habitat&&p.inventory.road?costs.road:costs.habitat;
 if(cap.freight&&s.freight.haulers[id].level<5)desired=RULES5.freight.upgradeCosts[s.freight.haulers[id].level-1];
 if(cap.progress&&cap.raid&&own.filter(b=>b.kind==='base').length&&Object.values(s.units??{}).filter(g=>g.owner===id).length===0)desired={W:1,O:1};
 const sample=pick(all('sampleRedeem').filter(a=>a.reward!=='removePirate'||g.tiles.find(t=>t.id===s.pirate)?.corners.some(v=>s.buildings[v]?.owner===id)),a=>{
  const value={road:!ready?9:3,development:6,takeResource:2,supply:hand[a.resource]<(desired[a.resource]??0)?8:1,removePirate:6}[a.reward]??0;
  return value-cardCost(a)*.2+(a.edge?routeValue(a)*.02:0);
 });
 if(sample)return sample;
 if(routes.length&&!ready&&p.inventory.habitat&&n<Math.min(14,own.length*3+3))return pick(routes,routeValue);
 if(cap.invasion&&!cap.progress&&first('buy'))return first('buy');
 if(first('creditBuy')){
  const a=pick(all('creditBuy').filter(a=>hand[a.resource]<(desired[a.resource]??0)),a=>-hand[a.resource]);
  if(a&&(!cap.freight||s.creditStatus.balances[id]>=3))return a;
 }
 const swap=pick(all('exchange').filter(a=>hand[a.give]-a.rate>=(desired[a.give]??0)&&hand[a.take]<(desired[a.take]??0)),a=>-a.rate);
 if(swap)return swap;
 if(first('buy'))return first('buy');
 if(routes.length&&n<Math.min(13,own.length*3+3))return pick(routes,routeValue);
 if(first('creditExchange')){
  const exchange=pick(all('creditExchange').filter(a=>hand[a.resource]-a.rate>=Math.max(2,desired[a.resource]??0)),a=>-a.rate);
  if(exchange)return exchange;
 }
 return first('end')??actions[0];
}
