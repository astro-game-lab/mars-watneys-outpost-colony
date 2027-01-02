import {countLabel} from "./count-label.js";
import {actionArt,progressArt} from "./advanced-art.js";
// Presentation receives only the current seat's projection.
import {stack,sprite,label,orderedResourceKeys} from "./art.js";
import {tracks} from "./rules/development.js";

const names={
  research:["Research Lab","Data Center","Resource Network","Science Institute","Discovery Institute"],
  commerce:["Supply Depot","Trade Center","Trade Network","Trade Reserve","Trade Exchange"],
  security:["Security Office","Command Post","Guardian Corps","Operations Center","Planetary Command"]
};
export const trackKeys=Object.keys(names);
export const marauderCount=n=>countLabel(n,"Marauder");
const benefits={research:"Basic supply on a missed productive roll",commerce:"Commodity trades at 2:1",security:"Rank 3 promotion"};
export const pretty=k=>String(k).replace(/([a-z])([A-Z])/g,"$1 $2").replace(/[-_]/g," ").replace(/^./,c=>c.toUpperCase())
  .replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const paths={
  research:"M9 2h6m-5 0v8L3 21h18L14 10V2M7 15h10",
  security:"M12 2 3 6v6q1 6 9 10 8-4 9-10V6Z",
  commerce:"M8 3h8v8H8zM2 13h9v8H2zm11 0h9v8h-9zM12 3v3M6 13v3m12-3v3",
  confront:"M12 2 3 6v6q1 6 9 10 8-4 9-10V6ZM8 8l8 8m0-8-8 8",
  ready:"M3 13l6 6L21 5", deploy:"M12 3v18M3 12h18",promote:"M4 12l8-8 8 8M4 21l8-8 8 8",
  relocate:"M3 12h18M13 4l8 8-8 8",chase:"M2 5l7 7-7 7M12 5l7 7-7 7",
  perimeter:"M3 4h4v4h3V4h4v4h3V4h4v16H3z",progressDiscard:"M5 5h14l-2 16H7zM9 2h6M9 10l6 6m0-6-6 6",
  marauder:"M4 14V9a8 7 0 0 1 16 0v5l-4 2v5H8v-5ZM7 9l3 2m7-2-3 2M12 18v3",
  card:"M5 2h14v20H5zM9 7h6m-6 4h6m-6 4h3"
};
export function icon(key){
  if(key==="marauder")return '<svg aria-hidden="true" viewBox="0 0 64 64"><image href="'+sprite("assets/marauder.webp")+'" width="64" height="64"/></svg>';
  if(actionArt[key]||progressArt[key]) return '<svg aria-hidden="true" viewBox="0 0 64 64">'+(actionArt[key]??progressArt[key])+'</svg>';
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="'+(paths[key]??paths.card)+'"/></svg>';
}
export function reference(s,id){
  const p=s.players[id], sites=Object.values(s.buildings).filter(b=>b.kind==="base"&&b.owner===id);
  return trackKeys.map(k=>{
    const n=p.tracks[k], claim=s.claimsByTrack[k];
    const status=claim?.owner===id?(claim.secured?"Secured Base":"Base held"):
      claim?.secured?"Rival Base secured":!sites.length?"Requires an Outpost":
      n>=3&&!sites.some(b=>!b.baseTrack)?"No free Outpost":claim?"Rival holds Base":"Base unclaimed";
    const next=n===5?'<strong>Maximum level</strong>':
      '<div class="track-next-head"><small class="track-label">NEXT UPGRADE</small><div class="track-improvement">'+icon(k+"-"+(n+1))+'<strong>'+names[k][n]+'</strong></div></div><div class="track-cost">'+stack(tracks[k],1).repeat(n+1)+'<span>'+(n+1)+' '+label(tracks[k])+'</span></div><small class="track-requirement">'+
      (n===2?"Unlocks special ability":n===3?"Claim a Base if eligible":n===4?"Secure or claim the Base if eligible":"Requires an Outpost")+'</small>';
    return '<section class="track track-'+k+'"><header>'+icon(k)+'<b>'+pretty(k)+'</b><b>Level '+n+'/5</b></header><div class="track-current"><div class="track-improvement">'+icon(n?k+"-"+n:k)+'<div><small class="track-label">CURRENT DEVELOPMENT</small><strong>'+(names[k][n-1]??"Not developed")+'</strong></div></div><div class="track-draw">Progress cards<br/><span>'+(n?"Red die 1–"+(n+1):"No draw")+'</span></div></div>'+
      '<div class="track-benefit"><small class="track-label">ACTIVE BENEFITS</small><p>'+(n>=3?benefits[k]:"No special ability unlocked.")+' · '+status+'</p></div><div class="track-next">'+next+'</div></section>';

  }).join("");
}
const stamp=(file,size,y)=>'<image href="'+sprite("assets/"+file+".webp")+'" x="'+(-size/2)+'" y="'+y+'" width="'+size+'" height="'+size+'"/>';
export function helmet(rank,ready,color){
  return '<circle r="23" fill="#152432" stroke="'+color+'" stroke-width="4"/>'+stamp("guardian-"+rank+"-"+(ready?"ready":"standby"),34,-20)+
    Array.from({length:rank},(_,i)=>'<circle cy="16" cx="'+(i-(rank-1)/2)*8+'" r="2.6" fill="white"/>').join("");
}
export function marauderArt(){
  return '<circle r="25" fill="#152432" stroke="#bcc0c5" stroke-width="3"/>'+stamp("marauder",48,-24);
}
export function wall(color){
  return '<circle r="29" fill="none" stroke="'+color+'" stroke-width="3"/>';
}
export function advancedCosts(){
  const pic=(inner)=>'<svg viewBox="-34 -34 68 68">'+inner+'</svg>';
  const outpost='<circle r="23" fill="#132333" stroke="#eee" stroke-width="3"/><image href="'+sprite("assets/base.webp")+'" x="-26" y="-29" width="52" height="52"/>';
  return [[helmet(1,false,"white"),"Deploy / Promote Guardian","OW"],[helmet(1,true,"white"),"Ready Guardian","F"],[wall("white")+outpost,"Build Perimeter","MM"]]
    .map(([art,name,price])=>'<div class="costRow">'+pic(art)+'<div>'+name+'</div><div>'+orderedResourceKeys(price).map(k=>stack(k,1)).join("")+'</div></div>').join("");
}
export function baseArt(k,color){
  return '<circle r="26" fill="#142d38" stroke="'+color+'" stroke-width="4"/>'+stamp("ac-base-"+k,50,-25);
}

export const cardDescriptions={
control:"Choose both production dice; the event die is still random.",
efficiency:"Improve one development track at a discount of one commodity.",
fortification:"Add a Perimeter to an eligible Outpost at no resource cost.",
recalibration:"Exchange the number chits on two eligible hexes.",
hydroponics:"Collect two Food for each agricultural hex adjacent to your structures, subject to supply.",
expansion:"Upgrade an eligible Habitat for one Food and two Water.",
extraction:"Collect two Water for each ice-field hex adjacent to your structures, subject to supply.",
breakthrough:"Awarded immediately: +1 VP.",
"route-engineering":"Place up to two legal Roads without paying resources.",
refit:"Promote up to two eligible Guardians without paying resources.",
"supply-exchange":"Offer a basic resource to another player in exchange for a commodity; repeat with other eligible players.",
"priority-claim":"Choose an eligible higher-scoring player and take up to two available cards.",
envoy:"Place the Trade Envoy on an eligible resource hex; gain its special supply rate and VP.",
"trade-contract":"Choose a resource or commodity for special 2:1 exchanges this turn.",
"resource-consolidation":"Choose a basic resource and collect up to two from each opponent.",
"commodity-consolidation":"Choose a commodity and collect up to one from each opponent.",
clearance:"Remove an eligible open Road. If it was yours, you may place a free replacement.",
intelligence:"Choose a player and take one of their revealed progress cards.",
mobilization:"Ready all of your standby Guardians.",
displacement:"Select an eligible rival Guardian to displace; its owner must retreat if possible.",
levy:"Move the Space Pirate and take a random card from eligible adjacent opponents.",
charter:"Awarded immediately: +1 VP.",
defection:"Choose an opponent to remove a Guardian, then place an eligible Guardian on your network.",
solidarity:"Higher-scoring opponents each give you up to two cards.",
disruption:"Eligible opponents discard half of their resource and commodity cards."
};

// Notice text is derived from the public before/after structure projection,
// not private decisions. It also covers deferred downgrade selections.
export function raidSummary(raid,previous,current,players,crew,first){
  if(!raid)return "";
  const lost=Object.entries(previous).filter(([id,b])=>b.kind==="base"&&!b.baseTrack&&current[id]?.kind==="habitat"&&current[id]?.owner===b.owner).map(([,b])=>b.owner);
  if(!first)return lost.map(id=>crew[id].name+" lost an Outpost").join(" · ");
  if(raid.defended){
    const high=Math.max(...raid.force),leaders=players.filter(p=>high&&raid.force[p.id]===high);
    return marauderCount(raid.attack)+" · Defence "+raid.defense+" · Repelled"+leaders.map(p=>" · "+crew[p.id].name+(leaders.length===1?" +1 VP":" · progress card choice")).join("");
  }
  const exposed=players.filter(p=>Object.values(previous).some(b=>b.owner===p.id&&!b.baseTrack&&b.kind==="base"));
  const low=Math.min(...exposed.map(p=>raid.force[p.id]));
  const affected=exposed.filter(p=>raid.force[p.id]===low);
  return marauderCount(raid.attack)+" · Defence "+raid.defense+" · Breached"+affected.map(p=>" · "+crew[p.id].name+(lost.includes(p.id)?" lost an Outpost":" · Choose Outpost to downgrade")).join("");
}
