import {discovery} from "../discovery-profiles.js";
import {graph6} from "./discovery/geometry.js";
// Internal engine capabilities. Geometry is a pure function of the pinned
// profile and public layout draw. Never derive private outcomes from it.
import {researchSetup,researchPaths,researchThefts,establish} from "./research.js";
import { candidate } from "../candidates.js";
import {prosperity,caps5,usesRovers5} from "../prosperity-profiles.js";
import {prosperityMap} from "../prosperity-maps.js";
import { resolveProfile } from "../profiles.js";
import {v4Playable,usesProgress,v4Spec} from "../v4-profiles.js";
import {queueEffects} from "./continuation.js";
import {newSpatial} from "../v4-spatial.js";
import {podRoute,advancePods,maybePodPort,salvageRegion} from "./v4-pods.js";
import {numberRoute,advanceNumbers} from "./v4-numbers.js";
import {isCoastal,homeVertex,waterRouteAllowed,roverBranchAllowed} from "./v4-pipeline.js";
import {encounterRoad,encounterHabitat} from "./v4-encounters.js";
import {blockedRoad} from "./v4-outbreak.js";
import { coastOptions } from "../setup.js";
import { boardFor, shuffle, types, count, requireRule } from "./world.js";

import {laneOptions,raidChoices,trail} from "./territory.js";
const goals = {
  "pirate-territory":[10,0],"great-projects":[10,1],
  "beyond-the-outpost":[14,2], territories:[13,2],
  "into-the-unknown":[12,0], "across-the-barrens":[14,2],
  "uncharted-lands":[12,1], "lost-expedition":[13,0], "science-exchange":[14,0],
};
const cache = new Map();
let spatialSource;
export function installSpatial(source){
  requireRule(!spatialSource && typeof source==="function","Map source already configured");
  spatialSource=source;
}
export const frontier = s => s.version === 2 || v4Playable(s) || usesRovers5(s);
export const customGraph = s => frontier(s) || prosperity(s) || discovery(s);
export const land = t => t.resource !== "open" && t.resource !== "unknown";
export const roverCost = {P:1,O:1};

function fixture(config,seed) {
  requireRule(config.mapRevision===undefined || config.mapRevision===2025 && spatialSource,"Unsupported map revision");
  const key = [config.profileId,config.mapRevision,seed].join("|");
  if(!cache.has(key)){
    if(cache.size>=32) cache.delete(cache.keys().next().value);
    const {graph,assignment,pendingStations}=(config.mapRevision?spatialSource:candidate)(config,seed);
    cache.set(key,{graph,assignment,pendingStations});
  }
  return cache.get(key);
}
export function mapForV4(config,seed){
  const p=resolveProfile(config);
  requireRule(p.version===4,"Unsupported v4 map");
  if(p.mapRevision===2021){
    const key=[p.profileId,p.mapRevision,seed].join("|");
    if(!cache.has(key)){if(cache.size>=32)cache.delete(cache.keys().next().value);cache.set(key,newSpatial(config,seed));}
    return cache.get(key);
  }
  requireRule(p.mapRevision===2025,"Unsupported v4 map");
  const {seats,mode,scenarioId}=p;
  const legacy=resolveProfile({gameType:"frontier",seats,mode,scenarioId});
  return fixture({...legacy,mapRevision:2025},seed);
}
export function geometry(s) {
  if(discovery(s))return graph6(s);
  const profile=resolveProfile(s.config);
  if(prosperity(s)){requireRule(profile.profileId===s.config.profileId&&profile.rulesetVersion===s.config.rulesetVersion&&profile.mapRevision===s.config.mapRevision,"Invalid v5 profile pin");return prosperityMap(s.config,s.layout).graph;}
  requireRule(profile.profileId===s.config.profileId &&
    profile.rulesetVersion===s.config.rulesetVersion &&
    (s.version===4||Object.hasOwn(goals,profile.scenarioId)),"Invalid profile pin");
  if(s.version===4)return mapForV4(s.config,s.layout).graph;
  return fixture(s.config,s.layout).graph;
}
export function initialize(input,draw) {
  const p=resolveProfile(input);
  requireRule(Object.hasOwn(goals,p.scenarioId),"Scenario not enabled");
  const {gameType,scenarioId,seats,mode,profileId,rulesetVersion}=p;
  if(["lost-expedition","science-exchange","pirate-territory","great-projects"].includes(scenarioId))requireRule(input.mapRevision===2025,"Reviewed layout required");
  const config={gameType,scenarioId,seats,mode,profileId,rulesetVersion,fair:input.fair??true};
  if(input.mapRevision!==undefined)config.mapRevision=input.mapRevision;
  const base=boardFor(seats);
  const layout=draw(2**32);
  const {graph,assignment,pendingStations}=fixture(config,layout);
  const marker=type=>graph.markers.find(m=>m.type===type)?.at??null;
  const stations=graph.markers.filter(m=>m.type==="station")
    .map(m=>({edge:m.at,resource:m.resource??"any"}));
  const fog=p.board.concealed;
  const stationBag=pendingStations?shuffle([...types,...(seats>4?["O"]:[]),
    ...pendingStations.rates.filter(r=>r===3).map(()=>"any")],draw):[];
  const deck=shuffle(base.deck,draw);
  const extra=scenarioId==="lost-expedition"?expeditionSetup(graph,deck,seats):{};
  if(scenarioId==="science-exchange"){
    const {placements,...research}=researchSetup(p,graph,0);
    extra.research=research;
  }
  return {config,layout,stations,stationBag,...extra,
    tiles:assignment.map(({id,number,resource})=>({id,number,resource})),
    pirate:marker("land-threat"),travel:marker("travel-threat"),
    deck,rovers:{},fresh:[],moved:false,
    fog:fog?{terrain:shuffle(fog.terrain,draw),numbers:shuffle(fog.numbers,draw)}:null,
    territories:Array.from({length:seats},()=>({home:[],bonus:[]})),
    goal:goals[scenarioId][0],bonusValue:goals[scenarioId][1],
  };
}
export function stationActions(s) {
  const resource=s.stationBag.at(-1);
  return coastOptions(geometry(s),s.stations.map(t=>t.edge))
    .map(edge=>({type:"station",edge,resource}));
}
export function settleRegion(s,id,vertex) {
  if(s.version===4&&s.config.scenarioId==="salvage-fields")return salvageRegion(s,id,vertex);
  if(!s.bonusValue) return;
  const g=geometry(s), entry=s.territories[id];
  const regions=new Set(g.tiles.filter(t=>t.corners.includes(vertex) &&
    ![".","open","X","?"].includes(t.region)).map(t=>t.region));
  for(const r of regions) {
    if(entry.home.includes(r)||entry.bonus.includes(r)) continue;
    (s.phase==="initialHabitat"?entry.home:entry.bonus).push(r);
  }
}
export function habitatSites(s,id) {
  const g=geometry(s), landIds=new Set(s.tiles.filter(t=>s.expedition?!!t.number:land(t)).map(t=>t.id));
  const lane=s.fleet?.lanes[id];
  const p5=prosperity(s)?prosperityMap(s.config,s.layout):null;
  const beach=lane&&trail(g,lane).reached?lane.beach:null;
  return (s.phase==="initialHabitat"||s.research?g.initial:Object.keys(g.vertices)).filter(v=>
    (!lane||g.initial.includes(v)||v===beach)&&!(s.version===4&&s.units?.[v])&&
    (!p5||(!s.units?.[v]&&!p5.public.blockedVertices.includes(v)&&!g.vertices[v].tiles.some(t=>(s.scenario?.invasion?.occupation[t]??0)>=3)))&&
    (s.version!==4||!s.scenario.pipeline||homeVertex(s,v))&&
    (s.version!==4||encounterHabitat(s,v))&&
    (s.version!==4||!(s.scenario.pipeline||s.scenario.encounters)||s.phase!=="initialHabitat"||s.queue.length>s.players.length||
        Object.entries(s.buildings).some(([w,b])=>b.owner===id&&isCoastal(s,w))||isCoastal(s,v))&&g.vertices[v].tiles.some(t=>landIds.has(t)) &&
    g.incident[v].every(e=>g.edges[e].ends.every(w=>!s.buildings[w])) &&
    (s.phase==="initialHabitat"||g.incident[v].some(e=>s.rovers[e]===id||s.roads[e]===id&&(s.version!==4||!blockedRoad(s,e,g))||p5&&s.scenario?.canyons?.bridges[e]===id)))
    .map(vertex=>({type:(s.version===4&&usesProgress(s)||p5&&caps5(s).initialOutpost)&&s.phase==="initialHabitat"&&
      Math.floor((resolveProfile(s.config).placement.rounds*s.players.length-s.queue.length)/s.players.length)===1?"base":"habitat",vertex}));
}

export function placements(s,id,kind,remove=null) {
  const g=geometry(s), rover=kind==="rover", own=rover?s.rovers:s.roads;
  const p5=prosperity(s)?prosperityMap(s.config,s.layout):null;
  if(p5&&rover&&!caps5(s).rovers)return [];
  if(!remove && Object.entries(own).filter(([k,v])=>v===id&&!(p5&&!rover&&s.scenario?.canyons?.bridges[k]!==undefined)).length>=15) return [];
  const valid=new Set(s.tiles.filter(t=>rover?t.resource==="open":land(t)).map(t=>t.id));
  const out=[];
  for(const e of Object.values(g.edges)){
    // The inner frame borders every one-tile side. The outer frame has no graph edges.
    const rim=rover&&e.tiles.length===1;
    const marked=rover&&s.expedition&&s.expedition.sides.includes(e.id);
    if(p5&&(rover&&e.spoke||!rover&&p5.public.bridgeSites.includes(e.id)||e.tiles.some(t=>(s.scenario?.invasion?.occupation[t]??0)>=3)||s.scenario?.canyons?.bridges[e.id]!==undefined))continue;
    if(s.version===4&&(!waterRouteAllowed(s,e,kind,id,remove)||!rover&&(!encounterRoad(s,e)||blockedRoad(s,e.id,g))))continue;
    if(e.id in s.roads || e.id in s.rovers || (!rim&&!marked&&!e.tiles.some(k=>valid.has(k))) ||
       (rover && !s.fleet && e.tiles.includes(s.travel))) continue;
    if(e.ends.some(v=>{
      if(s.version===4&&rover&&!roverBranchAllowed(s,v,id,remove))return false;
      if(s.phase==="initialRoad") return v===s.anchor;
      if(s.buildings[v]) return s.buildings[v].owner===id;
      if(s.version===4&&s.units?.[v])return s.units[v].owner===id&&g.incident[v].some(k=>k!==remove&&own[k]===id);
      return g.incident[v].some(k=>k!==remove && (own[k]===id&&(s.version!==4||rover||!blockedRoad(s,k,g)) || p5&&!rover&&s.scenario?.canyons?.bridges[k]===id));
    })) out.push(remove?{type:"moveRover",from:remove,edge:e.id}:{type:kind,edge:e.id});
  }
  return s.fleet?laneOptions(s,g,id,out,rover,remove):out;
}

// Closing a route ignores rival interruptions. Enumerate vertex-simple
// building paths to lock their edges, independently of Longest Route.
export function movable(s,id) {
  if(s.moved) return [];
  const g=geometry(s), links=Object.keys(s.rovers).filter(k=>s.rovers[k]===id);
  const at=v=>g.incident[v].filter(k=>s.rovers[k]===id);
  const own=v=>s.buildings[v]?.owner===id||s.version===4&&s.units?.[v]?.owner===id;
  const locked=s.research?researchPaths(g,s.buildings,s.rovers,s.research,id).locked:new Set(), cycle=new Set(), loopEnds=new Set();
  function walk(start,v,seen,path) {
    for(const k of at(v)){
      if(path.includes(k)) continue;
      const w=g.edges[k].ends.find(x=>x!==v);
      if(w===start){
        if(own(start)){loopEnds.add(path[0]);loopEnds.add(k);}
        else for(const edge of [...path,k]) cycle.add(edge);
      } else if(own(w)){
        if(own(start)) for(const edge of [...path,k]) locked.add(edge);
      } else if(!seen.has(w)) walk(start,w,new Set([...seen,w]),[...path,k]);
    }
  }
  for(const v of new Set(links.flatMap(k=>g.edges[k].ends))) walk(v,v,new Set([v]),[]);
  return links.filter(k=>!locked.has(k) && !s.fresh.includes(k) &&
    (s.version!==4||canRemoveRoute(s,k,id)) &&
    (!s.fleet||!s.fleet.lanes[id].line.includes(k)||k===s.fleet.lanes[id].line.at(-1)&&s.fleet.lanes[id].lairs>0) &&
    (s.fleet||!g.edges[k].tiles.includes(s.travel)) &&
    (cycle.has(k)||loopEnds.has(k)||g.edges[k].ends.some(v=>!own(v)&&at(v).length===1)))
    .flatMap(k=>placements(s,id,"rover",k));
}

export function canRemoveRoute(s,key,owner){
  const g=geometry(s);
  return g.edges[key].ends.every(v=>s.units?.[v]?.owner!==owner||
    g.incident[v].some(e=>e!==key&&(s.roads[e]===owner||s.rovers[e]===owner)));
}
// v4 canonical construction path for ordinary, setup, free and relocated
// routes; future scenario hooks execute after this single authoritative commit.
export function commitRoute(s,id,c){
  requireRule(s.version===4,"Invalid route version");
  const kind=c.type==="moveRover"?"rover":c.type;
  requireRule(kind==="road"||kind==="rover","Invalid route kind");
  const valid=c.type==="moveRover"?movable(s,id):placements(s,id,kind);
  requireRule(valid.some(a=>a.edge===c.edge&&a.type===c.type&&a.from===c.from),"Invalid route");
  if(c.from){delete s.rovers[c.from];s.moved=true;}
  if(kind==="rover"){s.rovers[c.edge]=id;if(!c.from&&s.phase!=="initialRoad")s.fresh.push(c.edge);}
  else s.roads[c.edge]=id;
  (s.routeCommits??=[]).push({actor:id,type:c.type,edge:c.edge});
}
export function threats(s) {
  if(s.fleet)return raidChoices(s);
  if(s.research)return researchThefts(s,geometry(s),s.research);
  const g=geometry(s), out=[];
  const caps=s.version===4?v4Spec(s.config).capabilities:caps5(s);
  if(caps?.raid&&!s.raid.arrivals)return [];
  for(const [i,t] of s.tiles.entries()){
    if(t.resource==="unknown") continue;
    const travel=t.resource==="open";
    if(caps&&(!(travel?caps.travelPirate:caps.landPirate)||s.chasePiece&&s.chasePiece!==(travel?"travel":"land")))continue;
    if(s.expedition&&!travel&&!t.number)continue;
    if(s.projects&&travel)continue;
    if(t.id===(travel?s.travel:s.pirate)) continue;
    const owners=travel?g.tiles[i].sides.map(e=>s.rovers[e]):
      g.tiles[i].corners.map(v=>s.buildings[v]?.owner);
    const targets=new Set(owners.filter(id=>Number.isInteger(id)&&id!==s.active&&count(s.players[id].hand)));
    if(!targets.size) targets.add(null);
    for(const victim of targets) out.push({type:"pirate",piece:travel?"travel":"land",tile:t.id,victim});
  }
  // A single off-board destination has no adjacent owners. Apply the same
  // Fair filter as an empty Open hex, including when only empty moves exist.
  if(!s.projects&&s.travel!=="frame"&&(!caps||caps.travelPirate&&s.chasePiece!=="land")) out.push({type:"pirate",piece:"travel",tile:"frame",victim:null});
  const losses=c=>s.players[c.victim]?.losses??Infinity;
  const min=Math.min(...out.map(losses));
  return s.config.fair?out.filter(c=>losses(c)===min):out;
}

// Hold all claims until the last private choice. This provisional shortage
// policy uses Base per-resource settlement, independent of arrival order.
export function request(s,id,n=1) {
  if(!types.some(k=>s.bank[k])) return;
  s.claims ??= {owed:{},due:s.players.map(()=>({}))};
  s.claims.owed[id]=(s.claims.owed[id]??0)+n;
}
function receive(s,id,resource) {
  if(resource==="hub") request(s,id);
  else if(types.includes(resource)&&s.bank[resource]){
    s.bank[resource]--;
    s.players[id].hand[resource]++;
  }
}
export function startingYield(s,id,v) {
  const adjacent=geometry(s).vertices[v].tiles;
  for(const t of s.tiles) if(adjacent.includes(t.id)) receive(s,id,t.resource);
}
export function discover(s,id,edge) {
  if(!s.fog) return;
  const g=geometry(s);
  for(const key of new Set(g.edges[edge].ends.flatMap(v=>g.vertices[v].tiles))){
    const t=s.tiles.find(t=>t.id===key);
    if(t.resource!=="unknown") continue;
    const resource=s.fog.terrain.pop();
    requireRule(resource,"Empty fog");
    t.resource=resource;
    if(resource==="open"||resource==="barren") continue;
    t.number=s.fog.numbers.pop();
    requireRule(t.number,"Empty number pool");
    receive(s,id,resource);
  }
}
export function choose(s,id,resource) {
  const {owed,due}=s.claims;
  due[id][resource]=(due[id][resource]??0)+1;
  owed[id]--;
  if(!owed[id]) delete owed[id];
  if(Object.keys(owed).length) return;
  s.phase=s.claims.after;
  delete s.claims;
  return due;
}
export function extras(s,viewer) {
  return {
    ...(s.projects?{projects:s.projects}:{}),...(s.fleet?{fleet:s.fleet}:{}),
    ...(s.research?{research:s.research,...(s.winners?{winners:s.winners}:{})}:{}),
    ...(s.expedition?{expedition:s.expedition}:{}),
    layout:s.layout,rovers:s.rovers,travel:s.travel,moved:s.moved,fresh:s.fresh,
    territories:s.territories,goal:s.goal,bonusValue:s.bonusValue,
    ...(s.phase==="station"?{station:s.stationBag.at(-1)}:{}),
    ...(s.claims?{recipients:Object.keys(s.claims.owed).map(Number),
      choicesDue:s.claims.owed[viewer]??0}:{}),
  };
}

// The board shows the reward category and station type. Only the authoritative
// state holds the top cards removed from the shuffled development deck.
export function expeditionSetup(graph,deck,seats,progressive=false){
  const rewardCards={},rewards={};
  for(const {type,at,resource} of graph.markers){
    if(type==="point-reward")rewards[at]={kind:"point"};
    if(type==="card-reward"){
      rewards[at]={kind:"card"};
      if(!progressive)rewardCards[at]=deck.pop();
    }
    if(type==="station-reward")rewards[at]={kind:"station",resource:resource??"any"};
  }
  return {...(progressive?{}:{rewardCards}),expedition:{rewards,sides:Object.keys(rewards),points:Array(seats).fill(0),
    pending:Array.from({length:seats},()=>[])}};
}
export function recoveryActions(s){
  const types=new Set(s.expedition.pending[s.active]);
  if(!types.size)return [];
  const g=geometry(s),actions=[];
  for(const edge of coastOptions(g,s.stations.map(t=>t.edge))){
    if(!g.edges[edge].ends.some(v=>s.buildings[v]?.owner===s.active))continue;
    for(const resource of types)actions.push({type:"recover",resource,edge});
  }
  return actions;
}
export function recover(s,{edge,resource}){
  const waiting=s.expedition.pending[s.active];
  waiting.splice(waiting.indexOf(resource),1);
  s.stations.push({edge,resource});
  s.phase=s.afterRecovery;
  delete s.afterRecovery;
}
export function expeditionStep(s,c,actor){
  const x=s.expedition;
  if(c.type==="rover"||c.type==="moveRover"){
    const reward=x.rewards[c.edge];
    if(!reward)return;
    delete x.rewards[c.edge];
    if(reward.kind==="point")x.points[actor]++;
    if(reward.kind==="card"){
      if(s.version===4){
        if(Object.values(s.progressStock.piles).some(p=>p.length)){
          s.effects=queueEffects(s.effects,s.phase,[{actor,kind:"track",key:"expedition-progress",payload:{edge:c.edge}}],s.config.seats);
          s.phase="effect";
        }
      }else{
        s.players[actor].cards.push({kind:s.rewardCards[c.edge],turn:s.turn});
        delete s.rewardCards[c.edge];
      }
    }
    if(reward.kind==="station")x.pending[actor].push(reward.resource);
  }
  if((["rover","moveRover","habitat","recover"].includes(c.type)||s.version===4&&["base","effectChoose","progressChoose"].includes(c.type))&&
     actor===s.active&&s.phase!=="initialRoad"&&(s.version!==4||!["effect","progress"].includes(s.phase))&&recoveryActions(s).length){
    s.afterRecovery=s.phase;
    s.phase="recover";
  }
}

export function linkResearch(s,id){
  const {connected}=researchPaths(geometry(s),s.buildings,s.rovers,s.research,id);
  s.research=establish(s.research,id,connected);
}

// Resolve construction effects after the originating command has established
// its resume phase (including a progress-card continuation). Consume each
// commit once; no route mutation bypasses this event boundary.
export function flushRouteCommits(s){
  if(s.version!==4)return;
  const events=s.routeCommits??[];delete s.routeCommits;
  for(const event of events){
    if(s.expedition)expeditionStep(s,event,event.actor);
    if(s.scenario.pods)podRoute(s,event);
    else if(s.scenario.numbers)numberRoute(s,event);
    else discover(s,event.actor,event.edge);
    if(s.research)linkResearch(s,event.actor);
  }
  if(s.scenario.pods)advancePods(s);
  if(s.scenario.numbers)advanceNumbers(s);
}
