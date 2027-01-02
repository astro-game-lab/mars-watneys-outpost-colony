// Pure projected-state Discovery strategy. All ordinary choices are selected
// from the legal action list. No map seed, private fog pool, opponent hand,
// engine state, or external randomness is consulted. Distinct mobile Rover
// routing is bounded by the visible graph and per-turn movement ledger.
import {RULES6,discoverySpec} from "./discovery-profiles.js";
import {types,costs,count} from "./rules/world.js";
const best=(xs,f)=>{let chosen,high=-Infinity;for(const x of xs){const score=f(x);if(score>high){high=score;chosen=x;}}return chosen;};
const ordinary=k=>types.includes(k);
const slots=cargo=>cargo.reduce((n,c)=>n+(["colonist","meteorite"].includes(c.kind)?2:1),0);
const has=(cargo,k)=>cargo.some(c=>c.kind===k);
const missing=(hand,cost)=>Object.entries(cost).reduce((n,[k,v])=>n+Math.max(0,v-(hand[k]??0)),0);
const pips=t=>t?.number?6-Math.abs(7-t.number):0;
const sum=(xs)=>xs.reduce((n,x)=>n+x,0);

function publicModel(s,id,level,random){
 const d=s.discovery,g=s.geometry,p=s.players[id],cap=discoverySpec(s.config).capabilities,geo=s.discoveryGeometry??{};
 const hard=level==="Hard",easy=level==="Easy",tiles=Object.fromEntries(s.tiles.map(t=>[t.id,t]));
 const vertices=g.vertices,edges=g.edges,incident=g.incident??Object.fromEntries(Object.keys(vertices).map(v=>[v,Object.values(edges).filter(e=>e.ends.includes(v)).map(e=>e.id)])),
  region=geo.regions??g.regions??{},sites=d.sites, ownRovers=Object.values(d.rovers).filter(r=>r.owner===id),
  ownDepots=Object.entries(d.depots).filter(([,x])=>x.owner===id),ownBuildings=Object.entries(s.buildings).filter(([,b])=>b.owner===id);
 const all=t=>s.actions.filter(a=>a.type===t),first=t=>s.actions.find(a=>a.type===t);
 const pick=(xs,f)=>best(xs,x=>f(x)+random()*(easy?.7:hard?.001:.07));
 const at=v=>(vertices[v]?.tiles??[]).map(t=>tiles[t]);
 const known=t=>!!t&&(ordinary(t.resource)||["B","barren","mint","survey-basin","research-station"].includes(t.resource));
 const buildableTile=t=>known(t)&&(t.resource!=="research-station"||sites[t.id]?.crews?.some(c=>c.owner===id));
 const canSite=v=>!!vertices[v]&&!s.buildings[v]&&!s.units?.[v]&&at(v).some(buildableTile)&&
  !at(v).some(t=>t?.resource==="unknown"||t?.resource==="pirate-outpost"||t?.resource==="research-station"&&!buildableTile(t))&&
  !(incident[v]??[]).some(e=>edges[e].ends.some(w=>w!==v&&s.buildings[w]));
 const connected=v=>(incident[v]??[]).some(e=>s.roads[e]===id);
 const available=e=>!!edges[e]&&(edges[e].tiles.some(t=>["open","meteorite-field","mission-control"].includes(tiles[t]?.resource))||
   edges[e].tiles.length===1);
 const canCoast=v=>(incident[v]??[]).some(available);
 const founding=v=>canSite(v)&&canCoast(v)&&at(v).some(t=>buildableTile(t)&&["north","south"].includes(region[t.id]));
 const adjacent=e=>[...new Set((edges[e]?.ends??[]).flatMap(v=>incident[v]??[]))].filter(k=>k!==e);
 const fog=e=>(edges[e]?.ends??[]).some(v=>at(v).some(t=>t?.resource==="unknown"));
 const touching=(e,t)=>edges[e]?.ends.some(v=>vertices[v]?.tiles.includes(t));
 const occupancy=(e,r)=>Object.values(d.rovers).filter(q=>q.id!==r.id&&q.edge===e&&!q.inTransit).length;
 const delivery=e=>edges[e]?.ends.some(v=>geo.missionControl?.vertices?.includes(v));
 const resourcesAlready=new Set(ownBuildings.flatMap(([v])=>at(v).filter(t=>ordinary(t?.resource)).map(t=>t.resource)));
 const siteValue=v=>{
   const local=at(v),ordinaryTiles=local.filter(t=>ordinary(t?.resource)),production=sum(ordinaryTiles.map(pips)),diversity=new Set(ordinaryTiles.map(t=>t.resource)),
    newKinds=[...diversity].filter(k=>!resourcesAlready.has(k)).length;
   return production+diversity.size*1.4+newKinds*(hard?2:1)+
     sum(ordinaryTiles.map(t=>["P","O","F"].includes(t.resource)?pips(t)*.14:0))+
     local.filter(t=>t?.resource==="mint").reduce((n,t)=>n+pips(t)*.5,0)+
     (geo.surveySites??[]).filter(x=>x.vertices.includes(v)).length*2+
     (local.some(t=>t?.resource==="survey-basin")?4:0);
 };
 const routeValue=a=>{
   const future=edges[a.edge]?.ends.filter(v=>!s.buildings[v]&&!connected(v))??[];
   return Math.max(-20,...future.map(v=>canSite(v)?20+siteValue(v):
      Math.max(-9,...(incident[v]??[]).flatMap(e=>e===a.edge||s.roads[e]!==undefined?[]:edges[e].ends.filter(w=>w!==v)).map(w=>canSite(w)?10+siteValue(w)*.6:0))))-
      (ownBuildings.length>0&&ownBuildings.every(([v])=>!edges[a.edge].ends.includes(v))?.3:0);
 };
 const readySite=Object.keys(vertices).some(v=>canSite(v)&&connected(v));
 const newSites=Object.keys(vertices).filter(founding);
 const unrevealed=Object.values(tiles).some(t=>t.resource==="unknown");
 const viableExpansion=unrevealed||newSites.length>0;
 const crewSites=Object.entries(sites).filter(([,t])=>t.kind==="pirate-outpost"&&d.missions.liberation&&(t.crews?.length??0)<3||
  t.kind==="research-station"&&d.missions.innovation&&!t.crews?.some(c=>c.owner===id)&&
  (s.missions?.innovation?.positions?.[id]??d.missions.innovation.positions[id])<d.missions.innovation.steps);
 const availableEdges=Object.keys(edges).filter(available),fogEdges=availableEdges.filter(fog);
 const toVertex=v=>(incident[v]??[]).filter(available);
 function pathPlan(r,targets,onlyFirst=null){
   if(!targets.size||!available(r.edge))return null;
   // Single bounded Dijkstra pass. The first-step constraint comes directly
   // from legal moves, including current tribute and full-edge transit rules.
   const dist={[r.edge]:0},firstStep={},open=new Set([r.edge]),done=new Set();
   while(open.size){
     const at=best([...open],e=>-dist[e]);open.delete(at);if(done.has(at))continue;done.add(at);
     for(const e of adjacent(at)){
       if(!available(e)||done.has(e)||at===r.edge&&onlyFirst&&!onlyFirst.has(e))continue;
       const crowded=occupancy(e,r)>=2;
       if(crowded&&(fog(e)||targets.has(e)))continue;
       const toll=d.pirate?.owner!==null&&d.pirate?.owner!==id&&d.pirate?.hex&&
         (edges[at]?.tiles.includes(d.pirate.hex)||edges[e]?.tiles.includes(d.pirate.hex));
       const n=dist[at]+1+(crowded?.4:0)+(fog(e)?2:0)+(toll?.45:0);
       if(n<(dist[e]??Infinity)){dist[e]=n;firstStep[e]=at===r.edge?e:firstStep[at];open.add(e);}
     }
   }
   const destination=best([...targets.keys()].filter(e=>dist[e]!==undefined),e=>targets.get(e)-dist[e]*(easy?1.8:hard?2.55:2.2));
   if(!destination)return null;
   return {destination,first:firstStep[destination]??null,distance:dist[destination],score:targets.get(destination)-dist[destination]*(easy?1.8:hard?2.55:2.2)};
 }
 function targetMap(r){
   const t=new Map(),cargo=r.cargo??[];
   const add=(edge,value)=>{if(available(edge)&&occupancy(edge,r)<2&&value>(t.get(edge)??-Infinity))t.set(edge,value);};
   const atTile=(tile,value)=>{for(const e of availableEdges)if(touching(e,tile))add(e,value);};
   const atVertex=(v,value)=>{for(const e of toVertex(v))add(e,value);};
   const empty=cargo.length===0;
   if(has(cargo,"colonist")){
     if(p.inventory.habitat)for(const v of newSites)atVertex(v,55+siteValue(v)*.22);
     if(viableExpansion&&p.inventory.habitat)for(const e of fogEdges)add(e,newSites.length?21:48);
     // Return useless cargo to a Depot, not to a random mission site.
     if(!t.size)for(const [v] of ownDepots)atVertex(v,14);
     return t;
   }
   if(has(cargo,"meteorite")||has(cargo,"prototype")){
     for(const v of geo.missionControl?.vertices??[])atVertex(v,has(cargo,"meteorite")?90:85);
   }
   if(has(cargo,"crew")){
     for(const [tile,site] of crewSites){
       let value=site.kind==="research-station"?63+(site.benefit==="drive"?8:site.benefit==="exchange"?4:0):
         53+Math.min(2,site.crews?.length??0)*11+Math.min(2,cargo.filter(c=>c.kind==="crew").length)*3;
       if(site.kind==="pirate-outpost"&&(site.crews??[]).some(c=>c.owner===id))value+=3;
       atTile(tile,value);
     }
     if(unrevealed)for(const e of fogEdges)add(e,27);
     if(!t.size)for(const [v] of ownDepots)atVertex(v,12);
   }
   // Remaining capacity can carry another small Crew/Prototype, but never a
   // large Meteorite or Colonist into a partly full hold.
   if(slots(cargo)<2){
     for(const [tile,site] of Object.entries(sites))if(site.kind==="mint"&&site.crews?.some(c=>c.owner===id)&&crewSites.length)
        atTile(tile,52);
     for(const [v,dep] of ownDepots)for(const c of dep.cargo??[]){
       if(slots(cargo)+slots([c])>2)continue;
       if(c.kind==="colonist"&&viableExpansion&&p.inventory.habitat)atVertex(v,76);
       else if(c.kind==="crew"&&(crewSites.length||unrevealed&&cap.crews))atVertex(v,47);
       else if(c.kind==="prototype")atVertex(v,74);
       else if(c.kind==="meteorite"&&d.missions.recovery)atVertex(v,79);
     }
   }
   if(empty&&d.missions.recovery&&d.missions.recovery.positions[id]<d.missions.recovery.steps)
     for(const [tile,site] of Object.entries(sites))if(site.kind==="meteorite-field"&&site.meteorite)atTile(tile,73);
   if(empty&&unrevealed)for(const e of fogEdges)add(e,36);
   // Position an empty Rover at a friendly Depot for next-turn construction.
   // Never walk away from a Depot for another empty Depot without cargo.
   if(empty&&!t.size)for(const [v] of ownDepots)atVertex(v,11);
   return t;
 }
 function usefulCargo(c){return c.kind==="colonist"?viableExpansion&&p.inventory.habitat:
    c.kind==="crew"?crewSites.length||unrevealed&&cap.crews:
    c.kind==="prototype"?!!d.missions.innovation:!!d.missions.recovery;}
 return {d,g,p,cap,geo,hand:p.hand,tiles,vertices,edges,incident,hard,easy,all,first,pick,known,at,ownRovers,ownDepots,
   ownBuildings,canSite,siteValue,routeValue,available,readySite,newSites,unrevealed,viableExpansion,crewSites,
   targetMap,pathPlan,usefulCargo};
}

function movementChoice(s,id,m,steps){
 const {d,all,first,pick,siteValue,ownRovers,edges,targetMap,pathPlan,usefulCargo}=m,
   selected=d.rovers[d.movement?.selected],moves=all("discoveryMove");
 if(first("discoveryReveal"))return first("discoveryReveal");
 if(first("discoverySearch"))return first("discoverySearch");
 if(first("discoveryChasePirate"))return first("discoveryChasePirate");
 if(first("discoveryFound"))return pick(all("discoveryFound"),a=>siteValue(a.vertex));
 // Actual missions immediately consume suitable cargo and free capacity.
 if(first("discoveryDeliverCargo"))return first("discoveryDeliverCargo");
 if(first("discoveryAssignCrew"))return pick(all("discoveryAssignCrew"),a=>d.sites[a.tile].benefit==="drive"?4:d.sites[a.tile].benefit==="exchange"?3:2);
 if(first("discoveryDeployCrew"))return pick(all("discoveryDeployCrew"),a=>(d.sites[a.tile].crews?.length??0)*5);
 if(first("discoveryCollectMeteorite")&&d.missions.recovery.positions[id]<d.missions.recovery.steps)return first("discoveryCollectMeteorite");
 if(first("discoveryRecoverCrew")&&m.crewSites.length)return first("discoveryRecoverCrew");
 if(selected){
   const load=pick(all("discoveryTransfer").filter(a=>a.from==="depot").filter(a=>usefulCargo(d.depots[a.vertex].cargo.find(c=>c.id===a.cargo))),a=>{
      const c=d.depots[a.vertex].cargo.find(c=>c.id===a.cargo);return ({colonist:80,meteorite:75,prototype:70,crew:60})[c.kind]??0;
   });
   if(load)return load;
   // Legal first steps are explicit; only take a purposeful route, rather
   // than random moves that oscillate between edges and drain Oxygen.
   const targets=targetMap(selected),legalFirst=new Set(moves.map(a=>a.to)),
     plan=pathPlan(selected,targets,legalFirst),future=pathPlan(selected,targets);
   if(plan?.first&&plan.score>0&&steps<65){
     return moves.find(a=>a.to===plan.first);
   }
   if(first("discoveryBoost")&&steps<60&&!selected.revealStopped&&future?.first&&future.score>15&&future.distance>0&&
     selected.remaining===0)return first("discoveryBoost");
   // Useless cargo may be unloaded to make way for another mission. It
   // cannot be immediately reloaded because usefulCargo rejects it.
   const unload=all("discoveryTransfer").find(a=>a.from==="rover"&&!usefulCargo(selected.cargo.find(c=>c.id===a.cargo)));
   if(unload)return unload;
   if(selected.inTransit){if(moves.length)return moves[0];throw Error("Discovery bot stranded in crowded transit");}
   if(first("discoveryFinishRover"))return first("discoveryFinishRover");
 }
 const choices=all("discoverySelectRover");
 const next=pick(choices,a=>{
   const r=d.rovers[a.rover],plan=pathPlan(r,targetMap(r));
   return plan?plan.score+(r.cargo.length?3:0):-Infinity;
 });
 if(next&&steps<70&&pathPlan(d.rovers[next.rover],targetMap(d.rovers[next.rover]))?.score>10)return next;
 return first("discoveryEndMovement")??next??s.actions[0];
}

function actionChoice(s,id,m,steps){
 const {d,p,cap,hand,all,first,pick,ownRovers,ownDepots,ownBuildings,siteValue,routeValue,readySite,viableExpansion,unrevealed,crewSites,newSites}=m;
 if(steps>=28&&first("end"))return first("end");
 if(first("transferContamination"))return first("transferContamination");
 if(cap.progress){
   // Protect actual Outposts against the shared raid; otherwise favor
   // development levels and ordinary progress cards over speculative moves.
   const units=Object.values(s.units??{}).filter(u=>u.owner===id),active=sum(units.filter(u=>u.ready).map(u=>u.rank)),need=ownBuildings.filter(([,b])=>b.kind==="base").length;
   if(s.raid?.position>=4&&active<need){if(first("ready"))return first("ready");if(first("deploy")&&units.length<need)return first("deploy");if(first("promote"))return first("promote");}
   if(first("develop"))return pick(all("develop"),a=>(a.vertex?100:0)+(p.tracks?.[a.track]??0));
   if(steps<12&&first("playProgress"))return first("playProgress");
 }
 if(first("habitat"))return pick(all("habitat"),a=>siteValue(a.vertex));
 if(first("base"))return pick(all("base"),a=>siteValue(a.vertex));
 const allCargo=[...ownRovers.flatMap(r=>r.cargo),...ownDepots.flatMap(([,dep])=>dep.cargo)],
   colonists=allCargo.filter(c=>c.kind==="colonist").length,
   crews=allCargo.filter(c=>c.kind==="crew").length,
   carried=ownRovers.some(r=>r.cargo.some(c=>c.kind==="colonist")),
   waiting=ownDepots.some(([,dep])=>dep.cargo.length>0),
   roverStock=p.inventory.rover??0,needColonist=viableExpansion&&(p.inventory.habitat??0)>0&&colonists<1,
   needCrew=cap.crews&&(crewSites.length||unrevealed)&&crews<(ownRovers.length>=2?3:2),
   nearDepot=(v)=>ownRovers.some(r=>m.edges[r.edge]?.ends.includes(v)),
   waitingUnserved=ownDepots.some(([v,dep])=>dep.cargo.length&&!nearDepot(v)),
   buildRover=!ownRovers.length||waitingUnserved&&ownRovers.length<2||cap.crews&&ownRovers.length===1&&carried&&crews>0;
 const depotScore=a=>siteValue(a.vertex)+(nearDepot(a.vertex)?12:0)+(d.depots[a.vertex]?.cargo.length?3:0);
 if(buildRover&&first("buildDiscoveryRover"))return pick(all("buildDiscoveryRover"),a=>depotScore(a)+(d.depots[a.vertex].cargo.length?40:0));
 // Only replace an empty distant Rover if an unserved home Depot contains
 // useful physical cargo. Never delete a working expedition or payload.
 const replacement=pick(all("replaceDiscoveryRover").filter(a=>
   d.rovers[a.rover]?.cargo.length===0&&!m.edges[d.rovers[a.rover].edge]?.ends.includes(a.vertex)&&
   !nearDepot(a.vertex)&&d.depots[a.vertex].cargo.some(m.usefulCargo)),a=>depotScore(a)+d.depots[a.vertex].cargo.length*10);
 if(replacement&&waitingUnserved)return replacement;
 // Explicit disposal is exceptional: only make room for a useful new
 // cargo type if the old token offers no reachable strategic purpose.
 const disposal=all("discardDiscoveryCargo").find(a=>{
   const dep=d.depots[a.vertex],c=dep.cargo.find(x=>x.id===a.cargo);
   return !!c&&!m.usefulCargo(c)&&(needColonist||needCrew);
 });
 if(disposal)return disposal;
 if(needColonist&&first("buildColonist"))return pick(all("buildColonist"),a=>depotScore(a));
 if(needCrew&&first("buildCrew"))return pick(all("buildCrew"),a=>depotScore(a));
 if(first("depot"))return pick(all("depot"),a=>siteValue(a.vertex)+(ownDepots.length===1?5:0));
 if(cap.progress&&ownBuildings.some(([,b])=>b.kind==="base")&&!Object.values(s.units??{}).some(u=>u.owner===id)){
   if(first("deploy"))return first("deploy");
 }
 const roadUseful=all("road").filter(a=>routeValue(a)>0);
 if(!readySite&&p.inventory.habitat>0&&roadUseful.length&&ownBuildings.length>1&&
    Object.values(s.roads??{}).filter(actor=>actor===id).length<ownBuildings.length*3+2&&
    (!needColonist||!buildRover||ownRovers.length))return pick(roadUseful,routeValue);

 const goals=[];
 const goal=(cost,priority)=>goals.push({cost,priority});
 if(buildRover&&roverStock)goal(RULES6.cost.rover,30);
 if(needColonist&&p.inventory.colonist)goal(RULES6.cost.colonist,26);
 if(needCrew&&p.inventory.crew)goal(RULES6.cost.crew,23);
 if(readySite&&p.inventory.habitat)goal(costs.habitat,31);
 if(!readySite&&p.inventory.habitat&&p.inventory.road)goal(costs.road,17);
 if(p.inventory.depot&&ownBuildings.some(([v,b])=>b.kind==="habitat"&&(m.incident[v]??[]).some(m.available)))goal(RULES6.cost.depot,22);
 if(cap.progress){
  if(p.inventory.base&&ownBuildings.some(([,b])=>b.kind==="habitat"))goal(costs.base,29);
  if(ownBuildings.some(([,b])=>b.kind==="base")&&!Object.values(s.units??{}).some(u=>u.owner===id))goal({O:1,W:1},20);
 }
 const chosen=best(goals,x=>x.priority-missing(hand,x.cost)*4)??{cost:costs.habitat},desired=chosen.cost;
 const sample=m.pick(all("sampleRedeem"),a=>{
   const spent=(typeof a.pay==="string"?a.pay.split(","):[]).reduce((n,k)=>n+(s.survey?.mySamples?.find(t=>t.id===k)?.value??0),0);
   return (({road:readySite?2:9,supply:(hand[a.resource]??0)<(desired[a.resource]??0)?12:1,
     takeResource:4,movement:11,rover:10,secondMovement:11,development:5})[a.reward]??0)-spent*.1;
 });
 if(sample&&steps<22)return sample;
 if(first("creditBuy")){
   const buy=pick(all("creditBuy").filter(a=>(hand[a.resource]??0)<(desired[a.resource]??0)),a=>(desired[a.resource]??0)-(hand[a.resource]??0));
   if(buy&&(d.credits[id]>2||!d.pirate?.hex||d.pirate?.owner===id||!ownRovers.length||buildRover))return buy;
 }
 const trade=pick(all("exchange").filter(a=>(hand[a.give]??0)-a.rate>=(desired[a.give]??0)&&
    (hand[a.take]??0)<(desired[a.take]??0)),a=>(desired[a.take]??0)-(hand[a.take]??0)-a.rate*.2);
 if(trade)return trade;
 const sell=pick(all("creditExchange").filter(a=>(hand[a.resource]??0)-a.rate>=Math.max(desired[a.resource]??0,a.rate===1?1:2)),
   a=>-a.rate+(hand[a.resource]??0)*.05);
 if(sell&&(d.credits[id]<5||sell.rate===1)&&steps<20)return sell;
 // If all settlement goals are blocked, expand towards high-value sites
 // rather than endlessly switching resources with no useful build.
 if(roadUseful.length&&p.inventory.habitat>0&&Object.values(s.roads??{}).filter(actor=>actor===id).length<ownBuildings.length*3+2)
    return pick(roadUseful,routeValue);
 return first("end")??s.actions[0];
}

export function chooseDiscoveryBot(s,id,level,memory={},random=Math.random){
 if(!s.discovery||!s.actions?.length||!s.players[id]?.hand)throw Error("Missing projected Discovery bot decision");
 const steps=memory.steps??0;
 // Simple mandatory actors may be called before a geometry-driven action.
 const all=t=>s.actions.filter(a=>a.type===t),first=t=>s.actions.find(a=>a.type===t),p=s.players[id],hand=p.hand;
 if(s.phase==="start")return first("start")??s.actions[0];
 if(s.phase==="discard"){
   const pay={},copy={...hand};for(let i=0;i<s.owed[id];i++){
     const k=best(Object.keys(copy).filter(k=>copy[k]>0),k=>copy[k]);copy[k]--;pay[k]=(pay[k]??0)+1;
   }return {type:"discard",pay};
 }
 if(s.phase==="trade"){
   if(s.active===id)return first("settle")??first("cancel")??s.actions[0];
   const {give,want}=s.offer,missingGain=Object.keys(give).some(k=>!hand[k]&&give[k]>0);
   return (missingGain&&count(give)>=count(want)?first("accept"):null)??first("reject")??s.actions[0];
 }
 if(s.phase==="discoveryPirate"){
   return best(s.actions,a=>a.victim===null?-4:(s.players[a.victim]?.points??0)+random()*.1);
 }
 if(s.phase==="prosperity"){
   return best(s.actions,a=>a.token==="pass"?-5:-(s.survey?.mySamples?.find(t=>t.id===a.token)?.value??6));
 }
 if(first("progressBundle")){
   let left=s.progressChoice.quantity,pay={};
   for(const [k,n] of Object.entries(hand).sort((a,b)=>b[1]-a[1]))if(left&&n){pay[k]=Math.min(left,n);left-=pay[k];}
   return {...first("progressBundle"),pay};
 }
 if(s.phase==="progress")return s.actions.find(a=>a.target!=="done")??s.actions[0];
 if(["decision","retreat","effect"].includes(s.phase))return s.actions[0];
 if(s.phase==="roll")return first("roll")??s.actions[0];
 const m=publicModel(s,id,level,random);
 if(["initialDepot","initialHabitat"].includes(s.phase))return m.pick(s.actions,a=>m.siteValue(a.vertex)+(a.type==="depot"&&m.unrevealed?2:0));
 if(["initialRoad","freeRoad"].includes(s.phase))return m.pick(s.actions,m.routeValue);
 if(s.phase==="initialRover")return m.pick(s.actions,a=>m.siteValue(a.vertex));
 if(s.phase==="movement")return movementChoice(s,id,m,steps);
 if(s.phase==="action")return actionChoice(s,id,m,steps);
 return s.actions[0];
}
