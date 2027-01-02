// Approved Discovery originals, copied byte-for-byte from the owner-reviewed
// concept source archive (docs/discovery-assets.sha256). Existing Colony
// Rover, Pirate and Habitat sprites are intentionally reused.
import {sprite} from "./art.js";
import {countLabel} from "./count-label.js";
export const DISCOVERY_ART = Object.freeze({
  depot:"Depot", mint:"Mint", "pirate-outpost":"Pirate Outpost",
  "meteorite-field":"Meteorite Field", "mission-control":"Mission Control",
  "research-station":"Research Station", crew:"Crew", prototype:"Prototype",
  meteorite:"Meteorite", colonist:"Colonist"
});
export const discoveryFiles=Object.freeze(Object.keys(DISCOVERY_ART).map(k=>`assets/discovery/${k}.png`));
export const cargoKinds=Object.freeze(["colonist","crew","meteorite","prototype"]);
const existing=Object.freeze({rover:"assets/rover.svg",pirate:"assets/travel.svg",habitat:"assets/habitat.svg"});
export const discoveryFile=kind=>existing[kind]??(Object.hasOwn(DISCOVERY_ART,kind)?`assets/discovery/${kind}.png`:null);
export const discoveryName=k=>DISCOVERY_ART[k]??({rover:"Rover",pirate:"Space Pirate",habitat:"Habitat",open:"Open terrain",B:"Barren ground",barren:"Barren ground"})[k]??"Discovery object";
export const cargoName=(k,n=1)=>countLabel(n,discoveryName(k),k==="crew"?"Crew":discoveryName(k)+"s");
export const escapeDiscovery=value=>String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\"/g,"&quot;").replace(/'/g,"&#39;");
// Match the approved source design (world units, board at scale 1).
export const DISCOVERY_STYLE=Object.freeze({
  roverRadius:14.25, roverStroke:3, roverArt:27, roverPairOffset:16,
  depotRadius:24, depotStroke:4, depotArt:45.12,
  roverCargoRadius:11.1, depotCargoRadius:13.5, cargoStroke:1.5,
  cargoArtRatio:1.85, cargoTouch:.65, identicalOffset:5, distinctGap:1.2,
  siteArt:108, siteCrewRadius:12, siteCrewStroke:2, pirateRadius:24,
  pirateStroke:3.5,pirateArt:42, fill:"#152331",neutral:"#d8c7b4"
});
export function discoveryStamp(kind,size,x=0,y=0){
  const file=discoveryFile(kind);if(!file)return "";
  return `<image data-art="${file}" href="${escapeDiscovery(sprite(file))}" x="${x-size/2}" y="${y-size/2}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/>`;
}
export function discoveryImage(kind,size=32){const file=discoveryFile(kind);return file?`<img alt="" draggable="false" width="${size}" height="${size}" src="${escapeDiscovery(sprite(file))}">`:"";}
export function discoveryChit(kind,{radius=DISCOVERY_STYLE.roverRadius,color=DISCOVERY_STYLE.neutral,stroke=DISCOVERY_STYLE.roverStroke,art=radius*1.88}={}){
  if(!discoveryFile(kind))return "";
  return `<circle r="${radius}" fill="${DISCOVERY_STYLE.fill}" stroke="${escapeDiscovery(color)}" stroke-width="${stroke}"/>${discoveryStamp(kind,art)}`;
}
// Chit-only markup for top panels and guide costs; a caller wraps it in the
// existing action button to preserve the real legal-command handler.
export function discoveryPanelChit(kind,color=DISCOVERY_STYLE.neutral,size=30,stroke=2){
  const r=size/2-1.3;
  return `<svg class="discovery-panel-chit" width="${size}" height="${size}" viewBox="${-size/2} ${-size/2} ${size} ${size}" aria-hidden="true" style="width:${size}px;height:${size}px;flex:none;vertical-align:middle">${discoveryChit(kind,{radius:r,color,stroke,art:r*1.78})}</svg>`;
}
// Upper-right, upright research benefit identifiers match the approved revised
// radar illustration. No specialized bitmap or different station sprite.
export const researchBenefits=Object.freeze({
  drive:Object.freeze({name:"Drive Upgrade",description:"+1 Rover movement point",path:"M5 17a8 8 0 1 1 14 0M12 12l4-5M4 19h16"}),
  intelligence:Object.freeze({name:"Pirate Intelligence",description:"Improved chance to chase away the Space Pirate",path:"M12 2a10 10 0 1 0 10 10M12 6a6 6 0 1 0 6 6M12 12l7-7M12 12h.01M20 8h.01M8 15h.01"}),
  exchange:Object.freeze({name:"Exchange License",description:"One additional resource-to-Credits exchange",path:"M4 3h16v18H4zM7 7h10M7 11h7M7 16l3 2 4-4"})
});
const benefitAlias=Object.freeze({intel:"intelligence",license:"exchange","drive-upgrade":"drive","pirate-intelligence":"intelligence","exchange-license":"exchange"});
export const researchBenefitKey=k=>Object.hasOwn(researchBenefits,k)?k:benefitAlias[k]??null;
export function benefitBadge(k,radius=14.4){
  k=researchBenefitKey(k);if(!k)return "";
  const size=radius*1.5;
  return `<g class="research-benefit" data-benefit="${k}"><circle r="${radius}" fill="#172835" stroke="#bfb9af" stroke-width="1.4"/><g transform="translate(${-size/2} ${-size/2}) scale(${size/24})"><path d="${researchBenefits[k].path}" stroke="#fff3df" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g></g>`;
}
