import {phaseProjection} from "../prosperity/phases.js";
import {RULES6,caps6,targetFor6} from '../../discovery-profiles.js';
import {RULES5} from '../../prosperity-profiles.js';
import {ledgerFor} from '../../profiles.js';
import {types,count,costs,requireRule} from '../world.js';
import {holds,move,trade,tradeActions,settleClaims,validBundle} from '../actions.js';
import {unitActions,reserves,retreatActions} from '../units.js';
import {upgrades,pendingActions,fallback} from '../development.js';
import {progressActions,cannotEnd,clearProgressTurn} from '../progress.js';
import {surveyActions,surveyStarting,surveyProduction,surveyStep,surveyReplacementActions,replaceSample,surveyView} from '../prosperity/survey.js';
import {missionPoints,missionBreakdown,missionProduction} from './missions.js';
import {beginPiratePlacement,pirateActions,pirateStep} from './pirate.js';
import {map6,graph6,around,vertexTiles,isKnownLand,coastVertex,legalVertex,inventory6,roadChoices6,habitatChoices6,roverBuildChoices,capacity,legalCapacity} from './geometry.js';
import {beginMovement,movementActions,movementStep,placeRover,cargoToken} from './movement.js';
export const discoveryStock=(s,id)=>({...inventory6(s,id),...(caps6(s).progress?reserves(s,id):{})});
const owns=(s,id)=>s.players[id];
const pay=(s,id,cost)=>move(owns(s,id).hand,s.bank,cost,s.config.seats,ledgerFor(s.config));
const ensureDepot=(s,id,vertex)=>{s.buildings[vertex]={owner:id,kind:'depot'};s.discovery.depots[vertex]={owner:id,cargo:[]};};
function initialStructures(s,id){
 const {setup}=s.discovery,g=graph6(s),map=map6(s),kind=caps6(s).progress?(setup.round===0?'base':'depot'):(setup.round===0?'depot':'habitat');
 const candidates=kind==='depot'?map.starts.coastalVertices:map.starts.homeVertices;
 return candidates.filter(v=>legalVertex(s,g,v,id,{initial:true})&&(kind!=='depot'||coastVertex(s,g,v))).map(vertex=>({type:kind,vertex}));
}
function startingYield(s,id,v){
 const g=graph6(s),due={};for(const tile of vertexTiles(g,v)){const k=s.tiles.find(t=>t.id===tile)?.resource;if(types.includes(k))due[k]=(due[k]??0)+1;}
 for(const [k,n] of Object.entries(due)){const amount=Math.min(s.bank[k],n);if(amount)move(s.bank,owns(s,id).hand,{[k]:amount},s.config.seats,ledgerFor(s.config));}
}
function initialStep(s,id,a,draw){
 const d=s.discovery,u=d.setup;
 if(a.type==='road'){s.roads[a.edge]=id;s.phase='initialRover';return;}
 if(a.type==='buildDiscoveryRover'){placeRover(s,id,a.edge,[cargoToken(d,'colonist')]);s.queue.shift();if(s.queue.length){s.active=s.queue[0];s.phase='initialRoad';}else{s.active=u.order[0];s.phase='roll';if(s.config.seats>4){s.primary=s.active;s.role='primary';}delete d.setup;}return;}
 if(a.type==='depot'){ensureDepot(s,id,a.vertex);u.depots[id]=a.vertex;}else{s.buildings[a.vertex]={owner:id,kind:a.type};u.roads[id]=a.vertex;}
 if(u.round===1){startingYield(s,id,a.vertex);if(caps6(s).samples)surveyStarting(s,id,a.vertex,draw);}
 s.queue.shift();if(s.queue.length){s.active=s.queue[0];if(s.queue.length===s.players.length)u.round=1;s.phase=(caps6(s).progress?u.round===1:u.round===0)?'initialDepot':'initialHabitat';}
 else{s.queue=[...u.order];s.active=s.queue[0];s.phase='initialRoad';}
}
function economyActions(s,id){
 const p=owns(s,id),d=s.discovery,out=[],ledger=ledgerFor(s.config);
 if(d.credits[id]>=RULES6.credits.buy&&d.purchases[id]<RULES6.credits.buyLimit)for(const resource of types.filter(k=>s.bank[k]>0))out.push({type:'creditBuy',resource});
 for(const give of ledger.keys){
   const rates=new Set([types.includes(give)?RULES6.credits.rate:4]);if(p.tracks?.commerce>=3&&!types.includes(give)||p.tradeContract===give||s.envoy?.owner===id&&s.envoy.resource===give)rates.add(2);
   for(const rate of rates)if(p.hand[give]>=rate){if(types.includes(give))out.push({type:'creditExchange',resource:give,rate});for(const take of ledger.keys)if(take!==give&&s.bank[take]>0)out.push({type:'exchange',give,take,rate});}
   if(p.hand[give]>0&&d.licenseUses[id]<d.benefits[id].exchange)out.push({type:'creditExchange',resource:give,rate:1});
 }
 if(out.some(a=>a.type==='exchange'))out.push({type:'batch'});
 return out;
}
function builds(s,id){
 const p=owns(s,id),stock=inventory6(s,id),g=graph6(s),d=s.discovery,out=[];
 if(holds(p.hand,costs.road))out.push(...roadChoices6(s,id));
 if(holds(p.hand,costs.habitat))out.push(...habitatChoices6(s,id));
 if(stock.depot&&holds(p.hand,RULES6.cost.depot))for(const [vertex,b] of Object.entries(s.buildings))if(b.owner===id&&b.kind==='habitat'&&coastVertex(s,g,vertex))out.push({type:'depot',vertex});
 if(caps6(s).progress&&(stock.base||Object.values(s.buildings).some(b=>b.owner===id&&b.rebuild))&&holds(p.hand,costs.base))for(const [vertex,b] of Object.entries(s.buildings))if(b.owner===id&&b.kind==='habitat'&&(!Object.values(s.buildings).some(b=>b.owner===id&&b.rebuild)||b.rebuild))out.push({type:'base',vertex});
 if(holds(p.hand,RULES6.cost.rover)){
   if(stock.rover)out.push(...roverBuildChoices(s,id));
   else for(const r of Object.values(d.rovers).filter(r=>r.owner===id))for(const at of roverBuildChoices(s,id,null,true))out.push({type:'replaceDiscoveryRover',rover:r.id,vertex:at.vertex,edge:at.edge});
 }
 for(const kind of ['colonist','crew'])if(stock[kind]&&holds(p.hand,RULES6.cost[kind])){
   const owned=Object.entries(d.depots).filter(([,dep])=>dep.owner===id),legalDepots=owned.filter(([,dep])=>legalCapacity([...dep.cargo,{kind}]));
   for(const [vertex] of legalDepots)out.push({type:kind==='colonist'?'buildColonist':'buildCrew',vertex});
   if(!legalDepots.length)for(const [vertex,dep] of owned)for(const token of dep.cargo)out.push({type:'discardDiscoveryCargo',vertex,cargo:token.id});
 }
 return out.filter((a,i)=>out.findIndex(b=>JSON.stringify(a)===JSON.stringify(b))===i);
}
function returnCargo(d,c){if(c.kind==='meteorite')d.meteoriteSupply++;if(c.kind==='prototype')d.prototypeDiscarded=(d.prototypeDiscarded??0)+1;}
export function discoveryLegal(s,id){
 if(!Number.isInteger(id)||!s.players[id]||s.phase==='finished')return [];
 const d=s.discovery,p=owns(s,id);
 if(s.phase==='prosperity'&&caps6(s).samples)return surveyReplacementActions(s,id);
 if(s.phase==='progress'&&caps6(s).progress)return progressActions(s,id);
 if(s.phase==='decision'&&caps6(s).progress)return pendingActions(s,id);
 if(s.phase==='retreat'&&caps6(s).progress)return retreatActions(s,id);
 if(s.phase==='discard')return s.owed[id]?[{type:'discard'}]:[];
 if(s.phase==='trade')return tradeActions(s,p);
 if(s.phase==='discoveryPirate')return pirateActions(s,id,map6(s));
 if(id!==s.active)return [];
 switch(s.phase){
 case 'start':return [{type:'start'}];
 case 'initialDepot':case 'initialHabitat':return initialStructures(s,id);
 case 'initialRoad':return roadChoices6(s,id,d.setup.roads[id]);
 case 'initialRover':return roverBuildChoices(s,id,d.setup.depots[id]);
 case 'roll':return [{type:'roll'},...(caps6(s).progress?progressActions(s,id):[])];
 case 'freeRoad':return roadChoices6(s,id);
 case 'movement':return movementActions(s,id);
 case 'action':return [...(caps6(s).progress&&cannotEnd(s)?[]:[{type:'end'}]),...economyActions(s,id),...builds(s,id),...(s.role!=='secondary'&&(count(p.hand)||d.credits[id])?[{type:'offer'}]:[]),...(caps6(s).progress?[...progressActions(s,id),...unitActions(s,p).filter(a=>a.type!=='chase'),...upgrades(s,p)]:[]),...(caps6(s).samples?surveyActions(s,id,roadChoices6(s,id)):[])];
 default:throw Error('Unknown Discovery phase '+s.phase);
 }
}
function production(s,draw){
 const total=count(s.dice),g=graph6(s),before=s.players.map(p=>count(p.hand)),basicBefore=s.players.map(p=>types.reduce((n,k)=>n+p.hand[k],0));
 if(total===7){s.discovery.sevenResearch=!!caps6(s).progress;for(const p of s.players){const n=count(p.hand),cap=7+(caps6(s).progress?2*(3-reserves(s,p.id).perimeter):0);if(n>cap)s.owed[p.id]=Math.floor(n/2);}if(Object.keys(s.owed).length)s.phase='discard';else afterDiscoveryDiscard(s);return;}
 const due=s.players.map(()=>({})),commodities={P:'electronics',O:'lifeSupport',W:'fuel'};
 for(const tile of s.tiles)if(tile.number===total&&types.includes(tile.resource))for(const vertex of g.tiles.find(t=>t.id===tile.id).corners){
  const b=s.buildings[vertex];if(!b)continue;const h=due[b.owner],k=tile.resource;h[k]=(h[k]??0)+1;
  if(b.kind==='base'){const second=caps6(s).progress?(commodities[k]??k):k;h[second]=(h[second]??0)+1;}
 }
 settleClaims(s,due);const mint=missionProduction(s,total,map6(s));for(const p of s.players){s.discovery.credits[p.id]+=mint[p.id]??0;if(types.reduce((n,k)=>n+p.hand[k],0)===basicBefore[p.id])s.discovery.credits[p.id]+=RULES6.credits.noYield;}
 if(caps6(s).samples&&surveyProduction(s,total,draw))return;
 if(caps6(s).progress&&fallback(s,before))return;s.phase='action';
}
export const discoveryDistribute=production;
function sevenResearch(s){if(!s.discovery.sevenResearch)return;delete s.discovery.sevenResearch;const before=s.players.map(p=>count(p.hand));for(const p of s.players)if(p.tracks?.research>=3)s.discovery.credits[p.id]++;fallback(s,before);}
function afterDiscoveryDiscard(s){if(!beginPiratePlacement(s,s.active,'action',map6(s))){s.phase='action';sevenResearch(s);}}
export function points6(s,p){return Object.values(s.buildings).filter(b=>b.owner===p.id).reduce((sum,b)=>sum+(b.kind==='habitat'?1:2)+(b.baseTrack?2:0),0)+missionPoints(s,p.id)+(caps6(s).progress?(p.defender??0)+(s.progressStock?.players[p.id].awards.length??0)+Number(s.envoy?.owner===p.id):0);}
export function scoreDiscovery(s,allowFinish=false){for(const p of s.players)p.points=points6(s,p);if(allowFinish&&s.players[s.active].points>=targetFor6(s,s.active)){s.winner=s.active;s.phase='finished';return true;}return false;}
function advanceDiscovery(s,id){
 const d=s.discovery;if(caps6(s).progress)clearProgressTurn(s,id);d.purchases[id]=0;d.licenseUses[id]=0;d.movement=null;d.bonusRovers=[];s.turn++;s.used=false;
 if(s.role==='primary'){s.active=(s.primary+3)%s.players.length;s.role='secondary';d.purchases[s.active]=0;d.licenseUses[s.active]=0;s.phase='action';return;}
 if(s.role==='secondary'){s.primary=(s.primary+1)%s.players.length;s.active=s.primary;s.role='primary';s.cycle++;}else s.active=(id+1)%s.players.length;
 d.purchases[s.active]=0;d.licenseUses[s.active]=0;s.dice=null;s.lastRoll=null;s.phase='roll';
}
export function applyDiscovery(s,id,a,draw,shared){
 const d=s.discovery,p=owns(s,id),phase=s.phase;
 if(a.type==='start'){shared.start(s,draw);if(s.phase==='initialHabitat'){d.setup.order=s.queue.slice(0,s.players.length);s.phase=caps6(s).progress?'initialHabitat':'initialDepot';}return true;}
 if(['initialDepot','initialHabitat','initialRoad','initialRover'].includes(phase)){initialStep(s,id,a,draw);return true;}
 if(phase==='movement'){if(movementStep(s,id,a,draw)){if(!scoreDiscovery(s,true)){let bonus=d.bonusRovers.shift();while(bonus&&!d.rovers[bonus])bonus=d.bonusRovers.shift();if(bonus&&d.rovers[bonus])beginMovement(s,id,bonus);else advanceDiscovery(s,id);}}return true;}
 if(phase==='discoveryPirate'){pirateStep(s,id,a,map6(s),draw);if(s.phase==='action')sevenResearch(s);return true;}
 if(phase==='trade'||a.type==='offer'){trade(s,id,a);return true;}
 if(a.type==='roll'){shared.roll(s,draw);return true;}
 if(a.type==='discard'){requireRule(validBundle(a.pay,s.config.seats,ledgerFor(s.config))&&count(a.pay)===s.owed[id],'Incorrect discard');pay(s,id,a.pay);delete s.owed[id];if(!Object.keys(s.owed).length)afterDiscoveryDiscard(s);return true;}
 if(a.type==='creditBuy'){d.credits[id]-=RULES6.credits.buy;d.purchases[id]++;move(s.bank,p.hand,{[a.resource]:1},s.config.seats,ledgerFor(s.config));return true;}
 if(a.type==='creditExchange'){pay(s,id,{[a.resource]:a.rate});d.credits[id]++;if(a.rate===1)d.licenseUses[id]++;return true;}
 if(a.type==='end'){beginMovement(s,id);return true;}
 if(a.type==='road'){if(phase==='action')pay(s,id,costs.road);s.roads[a.edge]=id;if(phase==='freeRoad'&&(--s.remaining===0||!roadChoices6(s,id).length)){s.phase=s.resume;delete s.resume;delete s.remaining;}return true;}
 if(a.type==='depot'){pay(s,id,RULES6.cost.depot);ensureDepot(s,id,a.vertex);return true;}
 if(a.type==='habitat'||a.type==='base'){pay(s,id,costs[a.type]);s.buildings[a.vertex]={owner:id,kind:a.type};return true;}
 if(a.type==='buildDiscoveryRover'){pay(s,id,RULES6.cost.rover);placeRover(s,id,a.edge);return true;}
 if(a.type==='replaceDiscoveryRover'){pay(s,id,RULES6.cost.rover);const old=d.rovers[a.rover];for(const cargo of old.cargo)returnCargo(d,cargo);delete d.rovers[a.rover];d.bonusRovers=d.bonusRovers.filter(x=>x!==a.rover);placeRover(s,id,a.edge);return true;}
 if(a.type==='discardDiscoveryCargo'){const dep=d.depots[a.vertex],index=dep.cargo.findIndex(c=>c.id===a.cargo);requireRule(index>=0,'Missing cargo to discard');returnCargo(d,dep.cargo.splice(index,1)[0]);return true;}
 if(a.type==='buildCrew'||a.type==='buildColonist'){const kind=a.type==='buildCrew'?'crew':'colonist';pay(s,id,RULES6.cost[kind]);d.depots[a.vertex].cargo.push(cargoToken(d,kind));return true;}
 if(a.type==='sampleReplace'){replaceSample(s,id,a,draw);return true;}
 if(a.type==='sampleRedeem'||a.type==='transferContamination'){surveyStep(s,id,a,draw);return true;}
 return false; // shared progress cards, Guardians and exchange dispatch
}
export function projection6(s,viewer){
 const d=s.discovery,map=map6(s),g=map.graph;
 const sites=Object.fromEntries(Object.entries(d.sites).map(([id,t])=>[id,{kind:t.kind,region:t.region,...(t.kind==='mint'?{number:t.number,captured:true}:{}),...(t.index!=null?{index:t.index}:{}),...(t.benefit?{benefit:t.benefit}:{}),crews:(t.crews??[]).map(({owner,id})=>({owner,id})),...(t.kind==='meteorite-field'?{meteorite:t.meteorite}: {})}]));
 const discoveryGeometry={...map.public,pirateOutposts:Object.entries(sites).filter(([,t])=>['pirate-outpost','mint'].includes(t.kind)).map(([tile,t])=>({tile,...(t.kind==='mint'?{number:t.number}:{})})),meteoriteFields:Object.entries(sites).filter(([,t])=>t.kind==='meteorite-field').map(([tile,t])=>({tile,index:t.index})),researchStations:Object.entries(sites).filter(([,t])=>t.kind==='research-station').map(([tile,t])=>({tile,benefit:t.benefit}))};
 const rovers=Object.fromEntries(Object.entries(d.rovers).map(([id,r])=>[id,{id,owner:r.owner,edge:r.edge,cargo:r.cargo,...(d.movement&&r.owner===d.movement.actor?{remaining:r.remaining,finished:r.finished,inTransit:r.inTransit}: {})}]));
 const publicEvent=(v,keys)=>v?Object.fromEntries(keys.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]])):null;
 const recent={lastReveal:publicEvent(d.lastReveal,['actor','tile','resource','serial']),lastCaptures:d.lastCaptures.map(v=>({...publicEvent(v,['tile','participants','hero','serial']),rolls:v.rolls.map(r=>publicEvent(r,['actor','die','crew','total']))})),lastSearch:publicEvent(d.lastSearch,['actor','die','tile','serial']),lastChase:publicEvent(d.lastChase,['actor','rover','die','success','serial']),lastDelivery:publicEvent(d.lastDelivery,['actor','mission','serial']),lastFound:publicEvent(d.lastFound,['actor','vertex','serial'])};
 const missions=Object.fromEntries(Object.entries(d.missions).map(([k,t])=>[k,{positions:t.positions,leader:t.leader,steps:t.steps,milestones:t.milestones}]));
 const geometry={tiles:g.tiles.map(({id,x,y,corners,sides,region,kind})=>({id,x,y,corners,sides,region,kind})),vertices:g.vertices,edges:g.edges,incident:g.incident,bounds:g.bounds,regions:g.regions,perimeter:g.perimeter,markers:g.markers};
 return {goal:s.goal,geometry,discoveryGeometry,discovery:{rovers,depots:d.depots,sites,missions,credits:d.credits,benefits:d.benefits,pirate:d.pirate?{owner:d.pirate.owner,hex:d.pirate.hex}:null,movement:d.movement?{actor:d.movement.actor,selected:d.movement.selected,finished:d.movement.finished}:null,goal:s.goal,...recent},...(caps6(s).samples?{survey:surveyView(s,viewer),prosperityPhase:phaseProjection(s.prosperityFlow,viewer)}:{})};
}
export const missionVP6=(s,id)=>Object.fromEntries(Object.entries(missionBreakdown(s,id)).map(([k,v])=>[k,v.points]));
