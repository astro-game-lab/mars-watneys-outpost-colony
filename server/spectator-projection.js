// Explicit public wire schema. Never serialize a raw player projection or layout seed.
import {project} from "../src/rules/engine.js";
import {prosperity} from "../src/prosperity-profiles.js";
import {discovery} from "../src/discovery-profiles.js";
import {currentPhase} from "../src/rules/prosperity/phases.js";
import {customGraph,geometry} from "../src/rules/frontier.js";
import {boardFor} from "../src/rules/world.js";
import {usesProgress} from "../src/v4-profiles.js";
const scalar=v=>v===null||typeof v==="boolean"||typeof v==="string"||Number.isFinite(v)?v:undefined;
const pick=(o,keys)=>Object.fromEntries(keys.flatMap(k=>scalar(o?.[k])===undefined?[]:[[k,o[k]]]));
const list=x=>Array.isArray(x)?x.map(scalar).filter(v=>v!==undefined):[];
const dictionary=(map,fn)=>Object.fromEntries(Object.entries(map??{}).map(([k,v])=>[k,fn(v)]));
const tile=t=>({...pick(t,["id","resource"]),number:t.resource==="unknown"?null:(t.number??null)});
const roll=r=>r?{...pick(r,["revision","actor","opening","event","blockedTile"]),dice:list(r.dice),
  ...(r.raid?{raid:{...pick(r.raid,["attack","defense","defended"]),force:list(r.raid.force)}}:{})}:null;
const award=a=>a?pick(a,["revision","award","previous","holder"]):null;
const build=b=>pick(b,["owner","kind","color","baseTrack","perimeter"]);
const tracks=t=>pick(t,["research","commerce","security"]);
const config=c=>({...pick(c,["seats","mode","fair","gameType","scenarioId","profileId","rulesetVersion","mapRevision"]),
  ...(c.assignment?{assignment:{version:c.assignment.version,colors:list(c.assignment.colors)}}:{})});
// Base/Ascendancy graph indexes are frozen read-only Map facades, not
// actual Maps. Iterate the public graph to preserve all vertex/edge IDs.
const arrayOrEntries=x=>typeof x?.[Symbol.iterator]==="function"?Object.fromEntries(x):x;
const geometryCache=new Map();
// World lattice only. Exclude graph kind/region, resource assignment, seed and concealed marker data.
export function publicGeometry(s){
  const key=discovery(s)?["discovery",s.config.profileId,s.config.rulesetVersion,s.config.mapRevision,s.config.seats].join(":"):customGraph(s)?s.config.profileId+":"+s.layout:"base:"+s.config.seats;
  if(geometryCache.has(key))return geometryCache.get(key);
  const g=customGraph(s)?geometry(s):boardFor(s.config.seats).graph;
  const out={
    tiles:g.tiles.map(t=>({...pick(t,["id","x","y"]),corners:list(t.corners),sides:list(t.sides)})),
    vertices:dictionary(arrayOrEntries(g.vertices),v=>({...pick(v,["id","x","y",...(prosperity(s)?["facilityCenter"]:[])]),tiles:list(v.tiles)})),
    edges:dictionary(arrayOrEntries(g.edges),e=>({...pick(e,["id",...(prosperity(s)?["spoke"]:[])]),ends:list(e.ends),tiles:list(e.tiles)})),
    ...(g.bounds?{bounds:{x:list(g.bounds.x),y:list(g.bounds.y)}}:{}),
    markers:(g.markers??[]).filter(m=>["convoy","wall","bridge","beacon","excluded"].includes(m.type)).map(m=>pick(m,["type","at","target","skip"])),
    frame:dictionary(g.frame,v=>list(v)),
  };
  if(geometryCache.size>=64)geometryCache.delete(geometryCache.keys().next().value);
  geometryCache.set(key,out);return out;
}
// A paused 1.5.0 room may have persisted its old public Base/Ascendancy
// snapshot or outbox. Repair only this known, seed-free graph format. This
// does not call Match, advance a sequence, reveal terrain, or change game state.
export function repairSnapshotGeometry(snapshot){
  const v=snapshot?.view;
  if(!v||![1,3].includes(v.version)||![3,4,5,6].includes(v.config?.seats)||!Array.isArray(v.geometry?.tiles))return snapshot;
  const g=v.geometry;
  if(g.tiles.every(t=>t.corners?.length===6&&t.sides?.length===6&&t.corners.every(id=>g.vertices?.[id]?.id===id)&&t.sides.every(id=>g.edges?.[id]?.id===id)))return snapshot;
  const geometry=publicGeometry({version:v.version,config:v.config});
  // Never substitute a different map for a malformed or foreign snapshot.
  if(g.tiles.length!==geometry.tiles.length||g.tiles.some((t,i)=>JSON.stringify(t)!==JSON.stringify(geometry.tiles[i])))return snapshot;
  return {...snapshot,view:{...v,geometry}};
}
// Discovery has no routes masquerading as mobile Rovers. All extension fields
// are nested so older clients can reject engine version 6 without confusion.
const discoveryMissions=["liberation","recovery","innovation"];
const cargoKinds=new Set(["colonist","crew","meteorite","prototype"]);
const cargo=x=>x&&cargoKinds.has(x.kind)?pick(x,["id","kind"]):null;
const cargoList=x=>Array.isArray(x)?x.map(cargo).filter(Boolean):[];
const knownNumber=t=>["P","M","O","F","W","mint"].includes(t.resource)&&Number.isInteger(t.number)&&t.number>=2&&t.number<=12&&t.number!==7?t.number:null;
const discoveryTile=t=>({...pick(t,["id","resource"]),number:knownNumber(t)});
const missionScores=x=>Object.fromEntries(discoveryMissions.flatMap(k=>Number.isFinite(x?.[k])?[[k,x[k]]]:[]));
function publicDiscovery(p){
  const d=p.discovery, g=p.discoveryGeometry, visible=new Map(p.tiles.filter(t=>t.resource!=="unknown").map(t=>[t.id,t]));
  const matching=(id,kinds)=>visible.has(id)&&kinds.includes(visible.get(id).resource);
  // Reveal annotations must refer to an already revealed matching tile.
  // In particular, a pirate outpost never publishes its concealed Mint disc.
  const sites=Object.fromEntries(Object.entries(d.sites??{}).filter(([id,x])=>matching(id,["pirate-outpost","mint","meteorite-field","research-station"])&&visible.get(id).resource===x.kind).map(([id,x])=>[id,{
    ...pick(x,["kind","region"]),
    ...(x.kind==="mint"?{number:knownNumber(visible.get(id)),captured:true}:{}),
    ...(x.kind==="meteorite-field"?{...pick(x,["index"]),meteorite:x.meteorite?.kind==="meteorite"?cargo(x.meteorite):null}:{}),
    ...(x.kind==="research-station"?pick(x,["benefit","index"]):{}),
    crews:Array.isArray(x.crews)?x.crews.map(c=>pick(c,["id","owner"])):[]
  }]));
  const discoveryGeometry={
    missionControl:g.missionControl&&matching(g.missionControl.tile,["mission-control"])?{...pick(g.missionControl,["tile"]),vertices:list(g.missionControl.vertices)}:null,
    surveySites:(g.surveySites??[]).map(v=>({...pick(v,["id","number"]),center:list(v.center),edges:list(v.edges),vertices:list(v.vertices)})),
    surveyBasins:(g.surveyBasins??[]).filter(v=>matching(v.id,["B","survey-basin"])).map(v=>({...pick(v,["id"]),numbers:list(v.numbers)})),
    regions:dictionary(g.regions,scalar),pirateFrame:g.pirateFrame?list(g.pirateFrame):null,pirateExcluded:list(g.pirateExcluded),
    pirateOutposts:Object.entries(sites).filter(([,x])=>["pirate-outpost","mint"].includes(x.kind)).map(([tile,x])=>({tile,...(x.kind==="mint"?pick(x,["number"]):{})})),
    meteoriteFields:Object.entries(sites).filter(([,x])=>x.kind==="meteorite-field").map(([tile,x])=>({tile,...pick(x,["index"])})),
    researchStations:Object.entries(sites).filter(([,x])=>x.kind==="research-station").map(([tile,x])=>({tile,...pick(x,["benefit","index"])}))
  };
  return {discoveryGeometry,discovery:{
    rovers:dictionary(d.rovers,r=>({...pick(r,["id","owner","edge","remaining","finished","inTransit"]),cargo:cargoList(r.cargo)})),
    depots:dictionary(d.depots,r=>({...pick(r,["owner"]),cargo:cargoList(r.cargo)})),
    sites,missions:Object.fromEntries(discoveryMissions.filter(k=>d.missions?.[k]).map(k=>{const t=d.missions[k];return [k,{...pick(t,["leader","steps"]),positions:list(t.positions),milestones:list(t.milestones)}];})),
    credits:list(d.credits),benefits:Array.isArray(d.benefits)?d.benefits.map(x=>({...pick(x,["drive","exchange"]),intelligence:list(x.intelligence)})):[],
    pirate:d.pirate?pick(d.pirate,["owner","hex"]):null,
    movement:d.movement?{...pick(d.movement,["actor","selected"]),finished:list(d.movement.finished)}:null,
    ...pick(d,["goal"])
  }};
}
export function projectSpectator(s){
  // Existing neutral view used only as an input for computed public inventory.
  // Every outgoing object field below has its own explicit allowlist.
  const p=project(s,null);
  const out={...pick(p,["version","revision","phase","pirate","active","turn","army","route","winner","primary","role","cycle","goal","bonusValue","travel"]),
    config:config(p.config),geometry:publicGeometry(s),tiles:p.tiles.map(discovery(s)?discoveryTile:tile),
    stations:p.stations.map(t=>pick(t,["edge","resource"])),roads:dictionary(p.roads,scalar),
    buildings:dictionary(p.buildings,build),dice:list(p.dice),lastRoll:roll(p.lastRoll),lastAward:award(p.lastAward),
    players:p.players.map(x=>({...pick(x,["id","points","vpCards","defender"]),inventory:{
      ...pick(x.inventory,["road","habitat","base","rover","perimeter",...(prosperity(s)?["bridge"]:[]),...(discovery(s)?["depot","colonist","crew"]:[])]),
      ...(x.inventory.ranks?{ranks:list(x.inventory.ranks)}:{})},
      // Public VP-card count is intentional; all other unplayed cards remain private.
      played:list(x.played).filter(k=>k==="guardian"),
      ...(x.tracks?{tracks:tracks(x.tracks)}:{}),
      ...(discovery(s)?{missionVP:missionScores(x.missionVP)}:{})
    })),actions:[]};
  if(p.winners)out.winners=list(p.winners);
  if(p.rovers)out.rovers=dictionary(p.rovers,scalar);
  if(p.projects)out.projects=p.projects.map(x=>x?pick(x,["id","level"]):null);
  if(p.fleet)out.fleet={position:p.fleet.position,
    lanes:p.fleet.lanes.map(l=>({...pick(l,["start","beach","fort","lairs"]),line:list(l.line),armour:list(l.armour)})),
    battle:p.fleet.battle?pick(p.fleet.battle,["id","die","power","lost","turn"]):null,
    raid:p.fleet.raid?{...pick(p.fleet.raid,["power","safe"]),results:p.fleet.raid.results.map(x=>pick(x,["id","result"]))}:null};
  if(p.research)out.research={reserve:p.research.reserve,data:list(p.research.data),sites:p.research.sites.map(x=>({...pick(x,["at","number","supply"]),linked:list(x.linked)}))};
  if(p.expedition)out.expedition={points:list(p.expedition.points),rewards:dictionary(p.expedition.rewards,x=>pick(x,["kind","resource"]))};
  if(p.units)out.units=dictionary(p.units,x=>pick(x,["owner","rank","ready"]));
  if(p.raid)out.raid=pick(p.raid,["position","arrivals"]);
  if(p.claimsByTrack)out.claimsByTrack=dictionary(p.claimsByTrack,x=>pick(x,["owner","vertex","secured"]));
  if(p.envoy)out.envoy=pick(p.envoy,["owner","tile"]);
  if(usesProgress(s))out.progress=p.progress.map(x=>({awards:list(x.awards)}));
  if(p.supplyPods)out.supplyPods={locations:list(p.supplyPods.locations),secured:list(p.supplyPods.secured)};
  if(p.productionNumbers)out.productionNumbers={reserve:p.productionNumbers.reserve};
  if(p.pipeline)out.pipeline={sites:dictionary(p.pipeline.sites,scalar),complete:p.pipeline.complete,credits:list(p.pipeline.credits),dry:list(p.pipeline.dry),basin:scalar(p.pipeline.basin)};
  if(p.encounters)out.encounters={locations:p.encounters.locations.map(x=>pick(x,["vertex"])),counts:list(p.encounters.counts),crossed:list(p.encounters.crossed)};
  if(p.outbreak)out.outbreak={...pick(p.outbreak,["remaining","cleared","deployed"]),occupied:dictionary(p.outbreak.occupied,scalar),blockedRoads:list(p.outbreak.blockedRoads),blockedBuildings:list(p.outbreak.blockedBuildings)};
  if(prosperity(s)){
    const g=p.prosperityGeometry;
    out.prosperityGeometry={
      surveySites:g.surveySites.map(v=>({...pick(v,["id","number"]),center:list(v.center),edges:list(v.edges),vertices:list(v.vertices)})),
      surveyBasins:g.surveyBasins.map(v=>({...pick(v,["id"]),numbers:list(v.numbers)})),
      canyonPaths:g.canyonPaths.map(list),bridgeSites:list(g.bridgeSites),extraRolls:dictionary(g.extraRolls,list),
      logisticsHubs:list(g.logisticsHubs),carrierOrigins:g.carrierOrigins.map(v=>pick(v,["edge","from","to","hub"])),
      guardianPosts:list(g.guardianPosts),occupationSites:list(g.occupationSites),blockedVertices:list(g.blockedVertices),
      facilitySites:dictionary(g.facilitySites,v=>({...pick(v,["type","center"]),spokes:list(v.spokes)}))
    };
    if(p.prosperityPhase)out.prosperityPhase=pick(p.prosperityPhase,["id","kind","actor","turn"]);
    if(p.survey)out.survey={contaminatedHolder:scalar(p.survey.contaminatedHolder),winTargets:list(p.survey.winTargets)};
    if(p.creditStatus)out.creditStatus={balances:list(p.creditStatus.balances),wealth:list(p.creditStatus.wealth)};
    if(p.bridges)out.bridges=dictionary(p.bridges,scalar);
    if(p.carriers)out.carriers={supply:p.carriers.supply,pieces:p.carriers.pieces.map(v=>pick(v,["edge","from","to"])),
      round:p.carriers.round?{actor:p.carriers.round.actor,bids:dictionary(p.carriers.round.bids,v=>pick(v,["oxygen","food"])),votes:dictionary(p.carriers.round.votes,v=>pick(v,["edge","from"]))}:null};
    if(p.invasion)out.invasion={occupation:dictionary(p.invasion.occupation,scalar),guardians:dictionary(p.invasion.guardians,v=>pick(v,["owner","rank","ready"])),captured:list(p.invasion.captured)};
    if(p.freight)out.freight={haulers:p.freight.haulers.map(v=>({...pick(v,["owner","position","level","movement","cargo","destination","delivered","deliveryReward"]),nextUpgrade:v.nextUpgrade?pick(v.nextUpgrade,["P","O","W"]):null})),obstacles:p.freight.obstacles.map(v=>pick(v,["id","edge"]))};
  }

  if(discovery(s)){
    Object.assign(out,publicDiscovery(p));
    if(p.survey)out.survey={contaminatedHolder:scalar(p.survey.contaminatedHolder),winTargets:list(p.survey.winTargets)};
    const continuation=currentPhase(s.prosperityFlow);
    if(p.survey&&continuation?.kind==="survey-replace")out.prosperityPhase=pick(continuation,["actor","kind"]);
  }
  return out;
}
const isFresh=(before,after)=>Number.isSafeInteger(after?.serial)&&before?.serial!==after.serial;
function discoveryEvents(before,next){
  const events=[],a=before.discovery,b=next.discovery;
  if(!a||!b||before.revision===next.revision)return events;
  const prior=new Map(before.tiles.map(t=>[t.id,t])),visible=new Map(next.tiles.filter(t=>t.resource!=="unknown").map(t=>[t.id,t]));
  const matching=(tile,kind)=>visible.get(tile)?.resource===kind;
  if(isFresh(a.lastReveal,b.lastReveal)&&prior.get(b.lastReveal.tile)?.resource==="unknown"&&matching(b.lastReveal.tile,b.lastReveal.resource))
    events.push({type:"discoveryReveal",...pick(b.lastReveal,["actor","tile","resource"])});
  const previousCaptures=new Set((a.lastCaptures??[]).map(x=>x.serial));
  for(const c of b.lastCaptures??[])if(Number.isSafeInteger(c.serial)&&!previousCaptures.has(c.serial)&&matching(c.tile,"mint")&&prior.get(c.tile)?.resource==="pirate-outpost"){
    previousCaptures.add(c.serial);
    events.push({type:"discoveryCapture",...pick(c,["tile","hero"]),participants:list(c.participants),rolls:Array.isArray(c.rolls)?c.rolls.map(r=>pick(r,["actor","die","crew","total"])):[]});
  }
  if(isFresh(a.lastSearch,b.lastSearch))events.push({type:"discoverySearch",actor:scalar(b.lastSearch.actor)??before.active,...pick(b.lastSearch,["die"]),tile:matching(b.lastSearch.tile,"meteorite-field")?b.lastSearch.tile:null});
  if(isFresh(a.lastChase,b.lastChase))events.push({type:"discoveryChase",actor:scalar(b.lastChase.actor)??before.active,...pick(b.lastChase,["rover","die","success"])});
  if(isFresh(a.lastDelivery,b.lastDelivery)&&["recovery","innovation"].includes(b.lastDelivery.mission))events.push({type:"discoveryDelivery",...pick(b.lastDelivery,["actor","mission"])});
  if(isFresh(a.lastFound,b.lastFound)&&!before.buildings[b.lastFound.vertex]&&next.buildings[b.lastFound.vertex]?.kind==="habitat"&&next.buildings[b.lastFound.vertex]?.owner===b.lastFound.actor)events.push({type:"discoveryFound",...pick(b.lastFound,["actor","vertex"])});
  for(const [actor,n] of (b.credits??[]).entries())if(Number.isFinite(n)&&Number.isFinite(a.credits?.[actor])&&n!==a.credits[actor])events.push({type:"credits",actor,change:n-a.credits[actor]});
  if(next.scenario?.survey&&before.scenario?.survey?.contaminatedHolder!==next.scenario.survey.contaminatedHolder)events.push({type:"contamination",actor:scalar(next.scenario.survey.contaminatedHolder)});
  return events;
}
// Only rule-public events, derived from committed before/after states, not raw commands.
export function publicEvents(before,next){
  const events=[];
  if(next.lastRoll&&next.lastRoll.revision===next.revision)events.push({type:"dice",roll:roll(next.lastRoll)});
  if(next.lastAward?.revision===next.revision)events.push({type:"award",award:award(next.lastAward)});
  if(next.turn!==before.turn||next.active!==before.active)events.push({type:"turn",actor:next.active,turn:next.turn});
  for(const [v,b] of Object.entries(before.buildings??{})){
    if(b.kind==="base"&&!b.baseTrack&&next.buildings[v]?.kind==="habitat"&&next.buildings[v]?.owner===b.owner)events.push({type:"outpostLost",actor:b.owner});
  }
  for(const [v,b] of Object.entries(next.buildings??{})){
    const found=discovery(next)&&isFresh(before.discovery?.lastFound,next.discovery?.lastFound)&&next.discovery.lastFound.vertex===v;
    if(!found&&(!before.buildings[v]||before.buildings[v].kind!==b.kind&&(b.kind==="base"||discovery(next)&&b.kind==="depot")))events.push({type:"structure",actor:b.owner,kind:b.kind,vertex:v});
  }
  for(const field of ["roads","rovers"])for(const [edge,owner] of Object.entries(next[field]??{})){
    if(before[field]?.[edge]!==owner)events.push({type:"route",actor:owner,kind:field==="roads"?(next.scenario?.canyons?.bridges[edge]!==undefined?"bridge":"road"):"rover",edge});
  }
  if(next.lastTrade?.revision===next.revision)events.push({type:"trade",...pick(next.lastTrade,["actor","partner"])});
  if(next.projects)for(const [id,p] of next.projects.entries())if(p&&(before.projects[id]?.id!==p.id||before.projects[id]?.level!==p.level))
    events.push({type:"project",actor:id,id:p.id,level:p.level});
  if(next.research)for(const [id,n] of next.research.data.entries())if(n!==before.research.data[id])
    events.push({type:"research",actor:id,change:n-before.research.data[id]});
  if(next.fleet?.battle&&JSON.stringify(next.fleet.battle)!==JSON.stringify(before.fleet?.battle))
    events.push({type:"outpostBattle",...pick(next.fleet.battle,["id","die","power","lost"])});
  if(next.fleet?.raid&&next.lastRoll?.revision===next.revision)
    events.push({type:"convoy",...pick(next.fleet.raid,["power","safe"]),results:next.fleet.raid.results.map(x=>pick(x,["id","result"]))});
  if(next.scenario?.pods?.secured){
    const a=before.scenario.pods,b=next.scenario.pods;
    for(const [i,x] of b.secured.entries())if(x.length!==a.secured[i].length)events.push({type:"podSecured",actor:i,count:x.length});
  }
  if(next.scenario?.pipeline?.credits){
    const a=before.scenario.pipeline,b=next.scenario.pipeline;
    for(const [id,n] of b.credits.entries())if(n!==a.credits[id])events.push({type:"pipelineCredit",actor:id,change:n-a.credits[id]});
    if(b.complete&&!a.complete)events.push({type:"pipelineComplete"});
  }
  if(next.scenario?.encounters?.claimed){
    const a=before.scenario.encounters,b=next.scenario.encounters;
    for(const [i,x] of b.claimed.entries())if(x.length!==a.claimed[i].length)events.push({type:"encounterCleared",actor:i,count:x.length});
  }
  if(next.scenario?.outbreak?.occupied){
    const a=before.scenario.outbreak,b=next.scenario.outbreak;
    if(b.deployed!==a.deployed||b.cleared.length!==a.cleared.length||JSON.stringify(a.occupied)!==JSON.stringify(b.occupied))
      events.push({type:"outbreak",deployed:b.deployed,cleared:b.cleared.length});
  }
  if(prosperity(next)){
    const a=before.scenario,b=next.scenario;
    if(b.survey&&b.survey.contaminatedHolder!==a.survey.contaminatedHolder)events.push({type:"contamination",actor:b.survey.contaminatedHolder});
    if(b.credits)for(const [actor,n] of b.credits.balances.entries())if(n!==a.credits.balances[actor])events.push({type:"credits",actor,change:n-a.credits.balances[actor]});
    if(b.carriers&&b.carriers.pieces.length!==a.carriers.pieces.length)events.push({type:"carrier",actor:before.active,edge:b.carriers.pieces.at(-1).edge});
    if(b.invasion){
      if(JSON.stringify(b.invasion.occupation)!==JSON.stringify(a.invasion.occupation))events.push({type:"invasion",occupied:Object.keys(b.invasion.occupation).length});
      for(const [actor,n] of b.invasion.captured.entries())if(n!==a.invasion.captured[actor])events.push({type:"capture",actor,change:n-a.invasion.captured[actor]});
    }
    if(b.freight)for(const [actor,h] of b.freight.haulers.entries()){
      if(h.level!==a.freight.haulers[actor].level)events.push({type:"haulerUpgrade",actor,level:h.level});
      if(h.delivered.length!==a.freight.haulers[actor].delivered.length)events.push({type:"cargoDelivery",actor,count:h.delivered.length});
    }
  }
  if(discovery(next))events.push(...discoveryEvents(before,next));
  if(next.phase==="finished")events.push({type:"finished",winner:next.winner,winners:list(next.winners)});
  return events;
}
