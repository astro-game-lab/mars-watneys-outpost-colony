import {prosperity,caps5} from "../prosperity-profiles.js";
import {caps6} from "../discovery-profiles.js";
import {graph6,map6,roadChoices6} from "./discovery/geometry.js";
import {allowedDiscoveryVertex,allowedDiscoveryRoad,renaissanceExpansionTargets,renaissanceNumberSites} from "./discovery/crossover.js";
import {beginPiratePlacement} from "./discovery/pirate.js";
import {prosperityMap} from "../prosperity-maps.js";
import {captureInvader,conqueredBuilding,invasionAfterBuild} from "./prosperity/invasion.js";
import {credits,changeCredits,canyonAward} from "./prosperity/credits.js";
// Original Colony technology-action rules. The catalogue uses Colony names,
// independent identifiers and original implementation. No UI or I/O here.
import {stock,stockView,deal,release,excess} from "./card-stock.js";
import {boardFor,types,count,requireRule} from "./world.js";
import {ledgerFor,commodities} from "../profiles.js";
import {move,holds,validBundle,roads,inventory} from "./actions.js";
import {unitActions,unitStep,reserves,destinations} from "./units.js";
import {upgrades,develop} from "./development.js";
import {usesProgress} from "../v4-profiles.js";
import * as F from "./frontier.js";
import {topologyView} from "./topology.js";
import {swapNumberTokens} from "./v4-numbers.js";
import {homeVertex} from "./v4-pipeline.js";
import {encounterRemote,encounterUpgrade} from "./v4-encounters.js";

const records = [
 ["research","control",2],["research","efficiency",2],["research","fortification",1],
 ["research","recalibration",2],["research","hydroponics",2],["research","expansion",2],
 ["research","extraction",2],["research","breakthrough",1,true],["research","route-engineering",2],["research","refit",2],
 ["commerce","supply-exchange",2],["commerce","priority-claim",2],["commerce","envoy",6],
 ["commerce","trade-contract",2],["commerce","resource-consolidation",4],["commerce","commodity-consolidation",2],
 ["security","clearance",2],["security","intelligence",3],["security","mobilization",2],
 ["security","displacement",2],["security","levy",2],["security","charter",1,true],
 ["security","defection",2],["security","solidarity",2],["security","disruption",2],
];
export const catalogue=Object.freeze(records.map(([pile,key,copies,publicAward=false])=>Object.freeze({pile,key,copies,publicAward})));
const keys=s=>ledgerFor(s.config).keys;
function profile(s){
  if(![4,5,6].includes(s.version))return boardFor(s.config.seats);
  const t=topologyView(caps6(s)?graph6(s):F.geometry(s));
  return {vertices:t.vertices.map(v=>v.id),edges:t.edges,
    incident:Object.fromEntries(t.vertices.map(v=>[v.id,t.incident(v.id)])),
    graph:{tiles:t.tiles,vertices:{get:t.vertex},edges:{get:t.edge}}};
}
const graph=s=>profile(s).graph;
const owns=(s,e,id)=>s.roads[e.id]===id||s.version===4&&s.rovers[e.id]===id;
const order=(s,actor)=>s.players.map((_,i)=>(actor+i+1)%s.players.length).filter(i=>i!==actor);
const pay=(s,id,bundle)=>{if(Object.keys(bundle).length)move(s.players[id].hand,s.bank,bundle,s.config.seats,ledgerFor(s.config))};
const transfer=(s,from,to,bundle)=>{if(Object.keys(bundle).length)move(from,to,bundle,s.config.seats,ledgerFor(s.config))};
const take=(s,id,key,n)=>{n=Math.min(n,s.bank[key]);if(n)transfer(s,s.bank,s.players[id].hand,{[key]:n})};
const positive=(s,id,filter=keys(s))=>filter.filter(k=>s.players[id].hand[k]>0);
const stockPlayer=(s,id)=>s.progressStock.players[id];
const cardKey=(s,id)=>s.progressStock.cards[id]?.key;
const target=(s,flow,kind,targets,extra={})=>{
  if(!targets.length)return false;
  s.progressFlow={...flow,...extra,id:"progress:"+s.progressSerial++,kind,targets:[...new Set(targets)]};
  s.phase="progress";return true;
};
const finish=s=>{s.progressFlow=null;s.phase="action";};
const baseSites=(s,id)=>Object.entries(s.buildings).filter(([_,b])=>b.owner===id&&b.kind==="habitat"&&(s.version!==4||encounterUpgrade(s,_)));
function legalUpgradeSites(s,id){
  const priority=baseSites(s,id).some(([_,b])=>b.rebuild);
  if(!priority&&!inventory(s,id).base)return [];
  return baseSites(s,id).filter(([_,b])=>!priority||b.rebuild).map(([v])=>v);
}
function deploySites(s,id){
  const {vertices,incident}=profile(s);
  return vertices.filter(v=>!s.units[v]&&!s.buildings[v]&&(s.version!==4||homeVertex(s,v))&&(s.version!==6||allowedDiscoveryVertex(s,id,v))&&incident[v].some(e=>owns(s,e,id)&&(s.version!==6||allowedDiscoveryRoad(s,id,e.id))));
}
function promoteSites(s,id){
  return unitActions(s,s.players[id],["promote"]).filter(a=>a.type==="promote").map(a=>a.vertex);
}
function perimeterSites(s,id){
  return unitActions(s,s.players[id],["perimeter"]).filter(a=>a.type==="perimeter").map(a=>a.vertex);
}
function routeChoices(s,id,kind=null){
  return (caps6(s)?roadChoices6(s,id).filter(a=>allowedDiscoveryRoad(s,id,a.edge)):roads(s,id)).filter(a=>!kind||a.type===kind)
    .map(a=>s.version===4?a.type+"|"+a.edge:a.edge);
}
function placeFree(s,id,target){
  if(s.version!==4){s.roads[target]=id;if(caps5(s)?.canyons)canyonAward(s,id,{type:"road",edge:target},"action");return;}
  const [type,edge]=target.split("|");
  F.commitRoute(s,id,{type,edge});
}
function openRoads(s){
  const {edges,incident}=profile(s);
  if(s.version===4){
    const g=F.geometry(s),out=[];
    for(const [kind,routes] of [["road",s.roads],["rover",s.rovers]])for(const [edge,id] of Object.entries(routes)){
      if(!F.canRemoveRoute(s,edge,id))continue;
      if(g.edges[edge].ends.some(v=>![s.buildings[v],s.units[v]].some(b=>b?.owner===id)&&
        g.incident[v].filter(e=>routes[e]===id).length===1))out.push(kind+"|"+edge);
    }
    return out;
  }
  return Object.entries(s.roads).filter(([e,id])=>(!caps5(s)?.canyons||s.scenario.canyons.bridges[e]===undefined&&(!graph(s).edges.get(e).tiles.some(t=>prosperityMap(s.config,s.layout).public.canyonPaths.flat().includes(t))||credits(s,s.active)>0))&&graph(s).edges.get(e).ends.some(v=>
    ![s.buildings[v],s.units[v]].some(b=>b?.owner===id)&&
    incident[v].filter(e=>s.roads[e.id]===id).length===1)).map(([e])=>e);
}
const numberSites=s=>caps6(s)?renaissanceNumberSites(s):caps5(s)?.invasion?s.tiles.filter(t=>t.number&&!prosperityMap(s.config,s.layout).public.occupationSites.includes(t.id)).map(t=>t.id):s.tiles.filter(t=>[3,4,5,9,10,11].includes(t.number)&&(s.version!==4||!s.scenario.encounters?.remote.includes(t.id))).map(t=>t.id);
const envoySites=(s,id)=>s.tiles.filter((t,i)=>types.includes(t.resource)&&(!caps5(s)?.invasion||(s.scenario.invasion.occupation[t.id]??0)<3)&&graph(s).tiles[i].corners.some(v=>s.buildings[v]?.owner===id)).map(t=>t.id);
const pirateSites=s=>caps5(s)?.invasion?s.tiles.filter(t=>graph(s).tiles.find(q=>q.id===t.id).corners.some(v=>s.buildings[v]&&s.buildings[v].owner!==s.active&&!conqueredBuilding(s,v))).map(t=>t.id):s.version===4?(s.raid.arrivals?s.tiles.filter(t=>F.land(t)&&t.id!==s.pirate).map(t=>t.id):[]):s.pirate===null?[]:s.tiles.filter(t=>t.id!==s.pirate).map(t=>t.id);
function aggregateTiles(s,id,key) {
  return s.tiles.filter((tile,i)=>tile.resource===key&&graph(s).tiles[i].corners.some(v=>s.buildings[v]?.owner===id)).length;
}
const choicePlayer=(s,actor,predicate)=>order(s,actor).filter(i=>predicate(i)).map(String);
function eligibleSupply(s,id){
  const p=s.players[id];
  return p.supplyPartners&&positive(s,id,types).length?choicePlayer(s,id,i=>!p.supplyPartners.includes(i)):[];
}
function discardOverflow(s,resume){
  const owing=excess(s.progressStock,s.active,4,false);
  if(!owing.length)return false;
  const actor=owing[0].actor;
  return target(s,{actor,card:"overflow",resume},"progress-card",stockPlayer(s,actor).privateIds,{quantity:owing[0].n});
}
// Draw queued rewards in order. Public VP awards enter the score immediately;
// non-turn overflow interposes a private choice before the next reward.
export function drainDraws(s,resume="production"){
  while(s.draws.length){
    const {actor,track}=s.draws.shift();
    deal(s.progressStock,actor,track);
    if(discardOverflow(s,resume))return true;
  }
  return false;
}
export function initializeProgress(s,draw){
  s.progressStock=stock(catalogue,s.players.length,draw);
  s.progressFlow=null;s.progressSerial=0;s.envoy=null;
}
export function progressView(s,viewer){
  const flow=s.progressFlow;
  const pending=flow?{actor:flow.actor,kind:flow.kind,card:flow.card}:null;
  if(pending&&viewer===flow.actor){
    const {id,targets,quantity,optional,mode,partner}=flow;
    Object.assign(pending,{id,targets,quantity,optional,mode,partner});
    if(flow.kind==="take-resource")pending.reveal={...s.players[flow.victim].hand};
    if(flow.kind==="take-progress")pending.reveal=stockPlayer(s,flow.victim).privateIds.map(id=>({id,key:cardKey(s,id)}));
  }
  return {progress:stockView(s.progressStock,viewer),progressChoice:pending,envoy:s.envoy,
    progressPiles:Object.fromEntries(Object.entries(s.progressStock.piles).map(([k,p])=>[k,p.length])),
    ...(Number.isInteger(viewer)&&s.players[viewer]?{contract:s.players[viewer].tradeContract??null,
      supplyExchange:!!eligibleSupply(s,viewer).length}:{})};
}
export function progressActions(s,id){
  if(!usesProgress(s)||!s.progressStock||!Number.isInteger(id)||!s.players[id])return [];
  const p=s.players[id];
  if(s.phase==="progress"){
    const f=s.progressFlow;if(!f||f.actor!==id)return [];
    if(f.kind==="bundle")return [{type:"progressBundle",choiceId:f.id}];
    return f.targets.map(t=>({type:"progressChoose",choiceId:f.id,target:t}));
  }
  if(id!==s.active||!["action","roll"].includes(s.phase))return [];
  const out=[];
  for(const cardId of stockPlayer(s,id).privateIds){
    const key=cardKey(s,cardId);
    if(s.phase==="roll"?key==="control":key!=="control"&&(key!=="levy"||caps5(s)?.invasion||caps6(s)?.pirate||(s.version===4?s.raid.arrivals>0:s.pirate!==null)))
      out.push({type:"playProgress",cardId});
  }
  if(s.phase==="action"){
    if(stockPlayer(s,id).privateIds.length>4)
      for(const cardId of stockPlayer(s,id).privateIds)out.push({type:"progressDiscard",cardId});
    if(eligibleSupply(s,id).length)out.push({type:"supplyExchange"});
  }
  return out;
}
export function cannotEnd(s){return usesProgress(s)&&s.progressStock.players[s.active].privateIds.length>4}
export function clearProgressTurn(s,id){
  delete s.players[id].tradeContract;delete s.players[id].supplyPartners;
}
function supplyStart(s,id){
  const candidates=eligibleSupply(s,id);
  if(!candidates.length){finish(s);return}
  target(s,{actor:id,owner:id,card:"supply-exchange"},"player",[...candidates,"done"],{optional:true});
}
function nextBundle(s,flow){
  const queue=flow.queue.slice();
  while(queue.length){
    const actor=queue.shift(),p=s.players[actor];
    const quantity=flow.card==="solidarity"?Math.min(2,count(p.hand)):Math.floor(count(p.hand)/2);
    if(quantity&&target(s,{...flow,actor,queue},"bundle",positive(s,actor),{quantity,mode:flow.card==="solidarity"?"give":"discard"}))return;
  }
  finish(s);
}
function nextRoad(s,flow){
  const targets=routeChoices(s,flow.owner);
  if(flow.remaining>0&&targets.length)target(s,{...flow,actor:flow.owner},"edge",[...targets,"done"],{optional:true});
  else finish(s);
}
function nextRefit(s,flow){
  const targets=promoteSites(s,flow.owner);
  if(flow.remaining>0&&targets.length)target(s,{...flow,actor:flow.owner},"vertex",[...targets,"done"],{optional:true});
  else finish(s);
}
function relocation(s,flow,from){
  const unit=s.units[from];delete s.units[from];
  const options=destinations(s,from,unit,true);
  if(options.length)target(s,{...flow,actor:unit.owner,unit,from},"retreat",options);
  else finish(s);
}
function defectionSites(s,id,rank){
  const stock=reserves(s,id).ranks;
  return deploySites(s,id).flatMap(v=>Array.from({length:rank},(_,i)=>i+1).filter(n=>stock[n-1]>0).map(n=>v+"|"+n));
}
export function playProgress(s,id,action){
  const p=s.players[id];
  requireRule(progressActions(s,id).some(a=>a.type===action.type&&a.cardId===action.cardId),"Unavailable progress action");
  if(action.type==="progressDiscard"){release(s.progressStock,id,action.cardId);return}
  const card=cardKey(s,action.cardId),resume=s.phase;release(s.progressStock,id,action.cardId);
  const flow={actor:id,owner:id,card,resume};
  let started=false;
  const begin=(kind,options,extra={})=>target(s,flow,kind,options,extra);
  switch(card){
    case "control":started=begin("dice",Array.from({length:36},(_,i)=>[Math.floor(i/6)+1,i%6+1].join(":")));break;
    case "efficiency":{
      const options=upgrades(s,p,1).map(a=>a.track+(a.vertex?"|"+a.vertex:""));
      started=begin("develop",options);break;
    }
    case "fortification":started=begin("vertex",perimeterSites(s,id));break;
    case "recalibration":started=begin("tile",numberSites(s).length>=2?numberSites(s):[]);break;
    case "hydroponics":take(s,id,"F",2*aggregateTiles(s,id,"F"));break;
    case "expansion":started=begin("vertex",caps6(s)?renaissanceExpansionTargets(s,id):holds(p.hand,{F:1,W:2})?legalUpgradeSites(s,id):[]);break;
    case "extraction":take(s,id,"W",2*aggregateTiles(s,id,"W"));break;
    case "route-engineering":nextRoad(s,{...flow,remaining:2});return;
    case "refit":nextRefit(s,{...flow,remaining:2});return;
    case "supply-exchange":p.supplyPartners??=[];supplyStart(s,id);return;
    case "priority-claim":started=begin("player",choicePlayer(s,id,i=>s.players[i].points>p.points&&count(s.players[i].hand)>0));break;
    case "envoy":started=begin("tile",envoySites(s,id));break;
    case "trade-contract":started=begin("resource",keys(s));break;
    case "resource-consolidation":started=begin("resource",types);break;
    case "commodity-consolidation":started=begin("resource",commodities);break;
    case "clearance":started=begin("edge",openRoads(s));break;
    case "intelligence":started=begin("player",choicePlayer(s,id,i=>stockPlayer(s,i).privateIds.length>0));break;
    case "mobilization":for(const unit of Object.values(caps5(s)?.invasion?s.scenario.invasion.guardians:s.units))if(unit.owner===id&&!unit.ready){unit.ready=true;unit.activated=s.turn;}break;
    case "displacement":if(caps5(s)?.invasion){started=begin("tile",Object.keys(s.scenario.invasion.occupation));break;}started=begin("vertex",Object.entries(s.units).filter(([v,g])=>g.owner!==id&&(s.version!==4||!encounterRemote(s,v))&&profile(s).incident[v].some(e=>owns(s,e,id))).map(([v])=>v));break;
    case "levy":
      if(caps6(s)){s.progressFlow=null;if(!beginPiratePlacement(s,id,"action",map6(s)))finish(s);return;}
      started=begin("tile",pirateSites(s));break;
    case "defection":if(caps5(s)?.invasion){started=begin("player",choicePlayer(s,id,i=>Object.values(s.scenario.invasion.guardians).some(u=>u.owner===i)));break;}started=begin("player",choicePlayer(s,id,i=>Object.entries(s.units).some(([v,u])=>u.owner===i&&(s.version!==4||!encounterRemote(s,v)))));break;
    case "solidarity":nextBundle(s,{...flow,queue:order(s,id).filter(i=>s.players[i].points>p.points)});return;
    case "disruption":nextBundle(s,{...flow,queue:order(s,id).filter(i=>s.players[i].points>=p.points)});return;
    default:throw Error("Card not playable");
  }
  if(!started)finish(s);
}
export function resolveProgress(s,id,action,draw){
  const f=s.progressFlow,p=s.players[id];requireRule(f&&id===f.actor&&action.choiceId===f.id,"Invalid progress choice");
  if(action.type==="progressBundle"){
    const bundle=action.pay;
    requireRule(f.kind==="bundle"&&validBundle(bundle,s.config.seats,ledgerFor(s.config))&&count(bundle)===f.quantity&&holds(p.hand,bundle),"Wrong card quantity");
    transfer(s,p.hand,f.mode==="give"?s.players[f.owner].hand:s.bank,bundle);
    nextBundle(s,f);return {};
  }
  const t=action.target;
  requireRule(action.type==="progressChoose"&&f.targets.includes(t),"Unavailable progress choice");
  switch(f.card){
    case "overflow":
      release(s.progressStock,id,t);
      s.progressFlow=null;
      if(discardOverflow(s,f.resume)||drainDraws(s,f.resume))return {};
      s.phase=f.resume;return {resume:f.resume};
    case "control": {
      const faces=t.split(":").map(Number);
      requireRule(faces.length===2&&faces.every(n=>Number.isInteger(n)&&n>=1&&n<=6),"Invalid dice");
      s.progressFlow=null;s.phase="roll";return {dice:faces};
    }
    case "efficiency":{
      const [track,vertex]=t.split("|");
      develop(s,p,{track,...(vertex?{vertex}:{})},b=>pay(s,id,b),1);if(caps5(s)?.invasion)invasionAfterBuild(s,{type:"develop"},"action",draw);break;
    }
    case "fortification":unitStep(s,p,{type:"perimeter",vertex:t},()=>{});break;
    case "recalibration":
      if(!f.first){target(s,f,"tile",numberSites(s).filter(v=>v!==t),{first:t});return {}}
      else if(s.version===4&&s.scenario.numbers)swapNumberTokens(s,f.first,t);
      else{const a=s.tiles.find(x=>x.id===f.first),b=s.tiles.find(x=>x.id===t);[a.number,b.number]=[b.number,a.number];}
      break;
    case "expansion":
      if(caps6(s)&&t.startsWith("depot|")){
        const v=t.slice(6);requireRule(renaissanceExpansionTargets(s,id).includes(t),"Invalid Depot upgrade");
        pay(s,id,{F:1,W:1});s.buildings[v]={owner:id,kind:"depot"};s.discovery.depots[v]={owner:id,cargo:[]};
      }else{pay(s,id,{F:1,W:2});s.buildings[t]={owner:id,kind:"base"};if(caps5(s)?.invasion)invasionAfterBuild(s,{type:"base",vertex:t},"action",draw);}break;
    case "route-engineering":
      if(t!=="done"){placeFree(s,id,t);nextRoad(s,{...f,remaining:f.remaining-1});return {}}break;
    case "refit":
      if(t!=="done"){unitStep(s,p,{type:"promote",vertex:t},()=>{});nextRefit(s,{...f,remaining:f.remaining-1});return {}}break;
    case "supply-exchange":
      if(t==="done")break;
      if(f.kind==="player"){
        target(s,f,"resource",positive(s,id,types),{partner:Number(t)});return {};
      }
      if(f.kind==="resource"){
        const other=f.partner;
        p.supplyPartners.push(other);
        const choices=positive(s,other,commodities);
        if(!choices.length){supplyStart(s,id);return {}}
        target(s,{...f,actor:other},"return-commodity",choices,{offered:t,partner:id});return {};
      }
      if(f.kind==="return-commodity"){
        const giver=s.players[f.owner],recipient=p;
        transfer(s,giver.hand,recipient.hand,{[f.offered]:1});
        transfer(s,recipient.hand,giver.hand,{[t]:1});
        supplyStart(s,f.owner);return {};
      }break;
    case "priority-claim":
      if(f.kind==="player"){
        const victim=Number(t);
        target(s,f,"take-resource",positive(s,victim),{victim,remaining:Math.min(2,count(s.players[victim].hand))});return {};
      }
      transfer(s,s.players[f.victim].hand,p.hand,{[t]:1});
      if(f.remaining>1&&positive(s,f.victim).length){target(s,f,"take-resource",positive(s,f.victim),{remaining:f.remaining-1});return {}}
      break;
    case "envoy":s.envoy={owner:id,tile:t,resource:s.tiles.find(x=>x.id===t).resource};break;
    case "trade-contract":p.tradeContract=t;break;
    case "resource-consolidation":case "commodity-consolidation":
      for(const other of s.players)if(other.id!==id){const n=Math.min(f.card==="resource-consolidation"?2:1,other.hand[t]);if(n)transfer(s,other.hand,p.hand,{[t]:n})}
      break;
    case "clearance":
      if(f.kind==="edge"){
        const [kind,edge]=s.version===4?t.split("|"):["road",t];
        const routes=kind==="rover"?s.rovers:s.roads,own=routes[edge]===id;
        if(caps5(s)?.canyons&&graph(s).edges.get(edge).tiles.some(t=>prosperityMap(s.config,s.layout).public.canyonPaths.flat().includes(t)))changeCredits(s,id,-1);
        delete routes[edge];
        if(s.version===4&&kind==="rover")s.fresh=s.fresh.filter(e=>e!==edge);
        const replacements=routeChoices(s,id,s.version===4?kind:null);
        if(own&&replacements.length){target(s,f,"replacement-edge",[...replacements,"done"],{optional:true});return {}}
      }else if(t!=="done")placeFree(s,id,t);
      break;
    case "intelligence":
      if(f.kind==="player"){
        const victim=Number(t);target(s,f,"take-progress",stockPlayer(s,victim).privateIds,{victim});return {};
      }
      stockPlayer(s,f.victim).privateIds.splice(stockPlayer(s,f.victim).privateIds.indexOf(t),1);
      stockPlayer(s,id).privateIds.push(t);break;
    case "displacement":
      if(caps5(s)?.invasion){captureInvader(s,id,t);break;}
      if(f.kind==="vertex"){relocation(s,f,t);return {}}
      s.units[t]=f.unit;break;
    case "levy":
      if(!caps5(s)?.invasion)s.pirate=t;
      for(const victim of new Set(graph(s).tiles[s.tiles.findIndex(x=>x.id===t)].corners.map(v=>caps5(s)?.invasion&&conqueredBuilding(s,v)?null:s.buildings[v]?.owner))){
        if(!Number.isInteger(victim)||victim===id||!count(s.players[victim].hand))continue;
        let n=draw(count(s.players[victim].hand));const key=keys(s).find(k=>(n-=s.players[victim].hand[k])<0);
        transfer(s,s.players[victim].hand,p.hand,{[key]:1});s.players[victim].losses++;
      }break;
    case "defection":
      if(caps5(s)?.invasion){const g=s.scenario.invasion.guardians;
        if(f.kind==="player"){const other=Number(t);target(s,{...f,actor:other},"edge",Object.keys(g).filter(e=>g[e].owner===other));return {};}
        if(f.kind==="edge"){const unit=g[t];delete g[t];const stock=reserves(s,f.owner).ranks;const options=Array.from({length:unit.rank},(_,i)=>i+1).filter(rank=>stock[rank-1]>0).map(rank=>t+"|"+rank);if(options.length){target(s,{...f,actor:f.owner},"replacement-edge",[...options,"done"],{optional:true});return {};}}
        else if(t!=="done"){const [edge,rank]=t.split("|");g[edge]={owner:id,rank:Number(rank),ready:false};}break;
      }
      if(f.kind==="player"){
        const other=Number(t);target(s,{...f,actor:other},"remove-guardian",Object.keys(s.units).filter(v=>s.units[v].owner===other&&(s.version!==4||!encounterRemote(s,v))));return {};
      }
      if(f.kind==="remove-guardian"){
        const unit=s.units[t];delete s.units[t];const legal=defectionSites(s,f.owner,unit.rank);
        if(legal.length){target(s,{...f,actor:f.owner},"place-guardian",[...legal,"done"],{unit,optional:true});return {}}
      }else if(t!=="done"){
        const [vertex,rank]=t.split("|");
        s.units[vertex]={id:"unit-"+s.revision,owner:id,rank:Number(rank),ready:f.unit.ready};
      }break;
    default:throw Error("Unsupported progress choice");
  }
  finish(s);return {};
}
export function resumeSupply(s,id){requireRule(eligibleSupply(s,id).length,"No supply exchanges available");supplyStart(s,id)}
