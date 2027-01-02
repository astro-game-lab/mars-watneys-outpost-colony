import {RULES6,caps6} from '../../discovery-profiles.js';
import {requireRule,types} from '../world.js';
import {map6,graph6,around,adjacentEdges,vertexTiles,openEdge,settledCount,unknownAt,depotAdjacent,legalCapacity,legalVertex,inventory6} from './geometry.js';
import {missionActions,missionStep,endMissionMovement} from './missions.js';
import {pirateActions,pirateStep,pirateMoveTribute,payPirateTribute} from './pirate.js';
export const nextId=(d,prefix)=>prefix+'-'+d.serial++;
export const cargoToken=(d,kind)=>({id:nextId(d,'cargo'),kind});
export function placeRover(s,actor,edge,cargo=[]){const d=s.discovery,id=nextId(d,'rover');d.rovers[id]={id,owner:actor,edge,cargo,remaining:0,finished:false,inTransit:false,moved:false,chased:false,oxygenUsed:false,tributePaid:false};return id;}
function roverReady(s,r){const m=s.discovery.movement;return r&&r.owner===m.actor&&!r.finished&&!m.finished.includes(r.id);}
export function beginMovement(s,actor,bonus=null){
 const d=s.discovery;s.phase='movement';d.movement={actor,selected:null,finished:[],searchUsed:false,bonus};
 for(const r of Object.values(d.rovers))if(r.owner===actor){Object.assign(r,{remaining:RULES6.movement.base+(d.benefits[actor]?.drive??0),finished:bonus!==null&&r.id!==bonus,inTransit:false,moved:false,chased:false,oxygenUsed:false,tributePaid:false,revealStopped:false});if(r.finished)d.movement.finished.push(r.id);}
}
function finishSelected(s){const d=s.discovery,m=d.movement,r=d.rovers[m.selected];if(r){requireRule(!r.inTransit,'Rover in transit');r.remaining=0;r.finished=true;if(!m.finished.includes(r.id))m.finished.push(r.id);}m.selected=null;}
function viableExit(s,r,e,tribute){
 const g=graph6(s),map=map6(s),d=s.discovery;
 return r.remaining>=2&&adjacentEdges(g,e).some(to=>to!==r.edge&&openEdge(s,g,to)&&settledCount(s,to,r.id)<RULES6.movement.edgeCapacity&&d.credits[r.owner]-tribute>=pirateMoveTribute(s,r.owner,{...r,edge:e,tributePaid:r.tributePaid||tribute>0},to,map));
}
function moveChoices(s,r){
 if(!r.remaining)return [];const d=s.discovery,g=graph6(s),map=map6(s),out=[];
 for(const to of adjacentEdges(g,r.edge))if(openEdge(s,g,to)){
  const tribute=pirateMoveTribute(s,r.owner,r,to,map),crowded=settledCount(s,to,r.id)>=RULES6.movement.edgeCapacity;
  if(d.credits[r.owner]<tribute)continue;
  if(crowded&&(unknownAt(s,g,to).length||r.inTransit||!viableExit(s,r,to,tribute)))continue;
  out.push({type:'discoveryMove',rover:r.id,to,tribute});
 }
 return out;
}
function transferChoices(s,r){
 const g=graph6(s),d=s.discovery,out=[];
 for(const [vertex,dep] of Object.entries(d.depots))if(dep.owner===r.owner&&depotAdjacent(g,r.edge,vertex)){
  for(const c of r.cargo)if(legalCapacity([...dep.cargo,c]))out.push({type:'discoveryTransfer',rover:r.id,vertex,from:'rover',cargo:c.id});
  for(const c of dep.cargo)if(legalCapacity([...r.cargo,c]))out.push({type:'discoveryTransfer',rover:r.id,vertex,from:'depot',cargo:c.id});
  if(r.cargo.length&&dep.cargo.length&&legalCapacity(dep.cargo)&&legalCapacity(r.cargo))out.push({type:'discoverySwap',rover:r.id,vertex});
 }
 return out;
}
export function movementActions(s,actor){
 const d=s.discovery,m=d.movement;if(s.phase!=='movement'||m?.actor!==actor||!m)return [];
 const r=d.rovers[m.selected],g=graph6(s),map=map6(s),out=[];
 if(d.pendingReveal)return d.pendingReveal.rover===m.selected?d.pendingReveal.tiles.map(tile=>({type:'discoveryReveal',rover:m.selected,tile})):[];
 if(r?.inTransit)return moveChoices(s,r);
 for(const q of Object.values(d.rovers))if(roverReady(s,q)&&q.id!==m.selected)out.push({type:'discoverySelectRover',rover:q.id});
 if(r&&roverReady(s,r)){
  out.push(...moveChoices(s,r),...transferChoices(s,r),{type:'discoveryFinishRover',rover:r.id});
  if(!r.oxygenUsed&&s.players[actor].hand.O>0&&!r.revealStopped)out.push({type:'discoveryBoost',rover:r.id});
  if(r.cargo.some(c=>c.kind==='colonist')&&inventory6(s,actor).habitat)for(const vertex of g.edges[r.edge].ends)if(legalVertex(s,g,vertex,actor,{found:true}))out.push({type:'discoveryFound',rover:r.id,vertex});
 }
 out.push(...missionActions(s,actor,map),...pirateActions(s,actor,map));
 out.push({type:'discoveryEndMovement'});return out;
}
function applyReveal(s,actor,r,tile){
 const d=s.discovery,map=map6(s),region=map.public.regions[tile],pool=d.privateFog[region],index=s.tiles.findIndex(t=>t.id===tile);
 requireRule(pool?.faces.length&&index>=0&&s.tiles[index].resource==='unknown','Unknown or exhausted Discovery reveal');
 const face=pool.faces.pop(),kind=face.kind??face.site??face.resource,resource=face.resource??kind;
 let number=face.number??null;
 if(types.includes(resource)){number=number??pool.numbers.pop();requireRule(Number.isInteger(number),'Missing production number');s.players[actor].hand[resource]+=Number(s.bank[resource]>0);if(s.bank[resource]>0)s.bank[resource]--;}
 else d.credits[actor]+=RULES6.credits.reveal;
 if(['pirate-outpost','meteorite-field','research-station'].includes(kind)){
  const site={kind,region,crews:[],...(kind==='meteorite-field'?{index:face.index??face.number,meteorite:null}:{}),...(kind==='research-station'?{benefit:face.benefit,index:face.index??null}:{}),...(kind==='pirate-outpost'?{number:d.mintNumbers.pop(),captured:false}:{})};
  requireRule(kind!=='pirate-outpost'||Number.isInteger(site.number),'Missing Mint number');d.sites[tile]=site;number=null;
 }
 s.tiles[index]={id:tile,number,resource:kind};
 d.pendingReveal=null;d.lastReveal={actor,tile,resource:kind,serial:d.serial++};r.remaining=0;r.revealStopped=true;
}
const missionTypes=new Set(['discoveryDeployCrew','discoveryRecoverCrew','discoverySearch','discoveryCollectMeteorite','discoveryAssignCrew','discoveryDeliverCargo']);
export function movementStep(s,actor,a,draw){
 const d=s.discovery,m=d.movement,r=d.rovers[a.rover],map=map6(s);
 switch(a.type){
 case 'discoverySelectRover':finishSelected(s);m.selected=r.id;return false;
 case 'discoveryFinishRover':finishSelected(s);return false;
 case 'discoveryBoost':s.players[actor].hand.O--;s.bank.O++;r.oxygenUsed=true;r.remaining+=RULES6.movement.oxygen;return false;
 case 'discoveryMove':
  payPirateTribute(s,actor,r,a.to,map);r.edge=a.to;r.moved=true;r.remaining--;r.inTransit=settledCount(s,r.edge,r.id)>=RULES6.movement.edgeCapacity;
  {const fog=unknownAt(s,map.graph,r.edge);if(fog.length){requireRule(!r.inTransit,'Cannot stop in full edge');d.pendingReveal={rover:r.id,tiles:fog};if(fog.length===1)applyReveal(s,actor,r,fog[0]);}}
  return false;
 case 'discoveryReveal':applyReveal(s,actor,r,a.tile);return false;
 case 'discoveryFound':{const at=a.vertex;s.buildings[at]={owner:actor,kind:'habitat'};d.lastFound={actor,vertex:at,serial:d.serial++};m.finished.push(r.id);m.selected=null;delete d.rovers[r.id];return false;}
 case 'discoveryTransfer':{const dep=d.depots[a.vertex],from=a.from==='rover'?r:dep,to=a.from==='rover'?dep:r,index=from.cargo.findIndex(c=>c.id===a.cargo);requireRule(index>=0,'Cargo not held');const token=from.cargo.splice(index,1)[0];requireRule(legalCapacity([...to.cargo,token]),'Cargo hold full');to.cargo.push(token);return false;}
 case 'discoverySwap':{const dep=d.depots[a.vertex];[dep.cargo,r.cargo]=[r.cargo,dep.cargo];return false;}
 case 'discoveryChasePirate':case 'discoveryPirate':pirateStep(s,actor,a,map,draw);return false;
 case 'discoveryEndMovement':finishSelected(s);endMissionMovement(s,actor,draw);return true;
 default:if(missionTypes.has(a.type)){if(a.type==='discoveryDeliverCargo'){const token=r.cargo.find(c=>c.id===a.cargo);d.lastDelivery={actor,mission:token?.kind==='meteorite'?'recovery':'innovation',serial:d.serial++};}missionStep(s,actor,a,map,draw);return false;}throw Error('Unsupported Discovery movement action');
 }
}
