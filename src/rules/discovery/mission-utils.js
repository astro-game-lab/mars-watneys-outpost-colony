// Shared geometry and physical cargo predicates for Discovery missions.
// Never infer eligibility from hidden assignments, only committed graph and
// revealed state. The map wrapper supplies immutable public annotations.
import {topologyView} from "../topology.js";
import {requireRule} from "../world.js";

export const discoveryState=s=>s.discovery;
export function missionGeometry(map){
  return {topo:topologyView(map.graph??map),pub:map.public??{}};
}
export const cargoUnits=c=>c?.kind==="colonist"||c?.kind==="meteorite"?2:1;
export const cargoSize=r=>(r?.cargo??[]).reduce((n,c)=>n+cargoUnits(c),0);
export const occupiedTransit=r=>!!(r?.inTransit||r?.transit);
export function selectedMissionRover(s,actor){
  const d=discoveryState(s),m=d?.movement,r=d?.rovers?.[m?.selected];
  if(s.phase!=="movement"||m?.actor!==actor||!r||r.owner!==actor||
    r.finished||m.finished?.includes(r.id)||occupiedTransit(r))return null;
  return r;
}
export const tileById=(s,id)=>s.tiles.find(t=>t.id===id);
export function touchesTile(topo,edge,tile){
  const e=topo.edge(edge),t=topo.tile(tile);
  return !!(e&&t&&(e.tiles.includes(tile)||e.ends.some(v=>t.corners.includes(v))));
}
export function onTile(topo,edge,tile){
  return !!topo.edge(edge)?.tiles.includes(tile);
}
export function nextMissionSerial(d){
  requireRule(Number.isSafeInteger(d.serial)&&d.serial>=0&&d.serial<Number.MAX_SAFE_INTEGER,"Invalid Discovery serial");
  return d.serial++;
}
export function newCargo(d,kind){return {id:kind+"-"+nextMissionSerial(d),kind};}
export function removeCargo(r,id,kind){
  const i=r.cargo.findIndex(c=>c.id===id&&(!kind||kind===c.kind));
  requireRule(i>=0,"Missing cargo");return r.cargo.splice(i,1)[0];
}
export function requireMissionAction(legal,a){
  // Exact shape, independent of the order in which a client sent JSON keys.
  requireRule(legal.some(x=>Object.keys(x).length===Object.keys(a).length&&
    Object.keys(x).every(k=>Object.hasOwn(a,k)&&x[k]===a[k])),"Illegal Discovery mission action");
}
