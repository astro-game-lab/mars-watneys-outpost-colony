// Pure Discovery presentation from the seat-authorized legal action list.
// ui: {btn(markup,callback,disabled,style,aria),send(action),close(),bin(bundle),
//       creditHolding(n),resourceHolding(key,n),costArt(type),takeChoices(actions),
//       chooseSelection(id)}. No cost, movement or permission is invented here.
import {RULES6,caps6} from "./discovery-profiles.js";
import {costs} from "./rules/world.js";
import {resourceHolding,colors,label,orderedResourceEntries} from "./art.js";
import {discoveryPanelChit as chit,discoveryImage,discoveryName,escapeDiscovery as esc,benefitBadge,cargoName} from "./discovery-art.js";
const names={road:"Road",habitat:"Habitat",base:"Outpost",depot:"Depot",buildDiscoveryRover:"Rover",buildColonist:"Colonist",buildCrew:"Crew"};
const kind={buildDiscoveryRover:"rover",buildColonist:"colonist",buildCrew:"crew"};
export const discoveryBuildTypes=Object.freeze(Object.keys(names));
const price=type=>costs[type]??RULES6.cost[kind[type]??type]??{};
export const discoveryBuildCost=price;
const art=(type,ui)=>["road","habitat","base"].includes(type)?ui.costArt(type):discoveryImage(kind[type]??type,32);
const arrow=(both=false)=>`<svg class="discovery-arrow" aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#d8c7b4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="width:22px;height:22px;flex:none"><path d="${both?'M3 8h18m-4-4 4 4-4 4M21 16H3m4-4-4 4 4 4':'M3 12h18m-6-6 6 6-6 6'}"/></svg>`;
const group=(label,...parts)=>`<span class="discovery-action-group"><span class="discovery-action-label">${esc(label)} ·</span>${parts.join("")}</span>`;
const divider='<span class="discovery-divider" aria-hidden="true"></span>';
const dot='<span class="discovery-dot" aria-hidden="true">·</span>';
const itemSort=(a,b)=>a.kind===b.kind?String(a.id)<String(b.id)?-1:1:a.kind<b.kind?-1:1;
const cargoColor=(crew,owner)=>crew[owner]?.color??colors[owner]??"#d8c7b4";
const cargoDisplay=(c,crew,action,ui,description)=>{
 const picture=chit(c.kind,c.owner===undefined?"#d8c7b4":cargoColor(crew,c.owner),25,1.5);
 return action?ui.btn(picture,()=>ui.send(action),false,"discovery-card-action",description):`<span class="discovery-held-chit" role="img" aria-label="${esc(description)}" title="${esc(description)}">${picture}</span>`;
};
const actionIcon=(icon,action,ui,title)=>ui.btn(icon,()=>ui.send(action),false,"discovery-card-action",title);
const holder=(holderKind,owner,cargo,crew,ui,resolveAction,description)=>`<span class="discovery-holder">${chit(holderKind,cargoColor(crew,owner),35)}${[...(cargo??[])].sort(itemSort).map(c=>cargoDisplay(c,crew,resolveAction(c),ui,description(c))).join("")}</span>`;
const siteDisplay=(s,tile,crew,ui,resolveCrew,description)=>{
 const site=s.discovery.sites[tile],k=site.kind==="pirate-outpost"&&site.captured?"mint":site.kind;
 return `<span class="discovery-holder"><span class="discovery-facility-panel">${discoveryImage(k,40)}${site.benefit?`<svg viewBox="-15 -15 30 30" width="17" height="17" aria-hidden="true" style="position:absolute;width:17px;height:17px;top:0;right:0">${benefitBadge(site.benefit,14.4)}</svg>`:""}</span>${(site.crews??[]).map(c=>cargoDisplay({...c,kind:"crew"},crew,resolveCrew(c),ui,description(c))).join("")}</span>`;
};
export function discoveryCosts(s,ui){
 const c=caps6(s);if(!c)return "";
 const rows=["road","habitat","depot","buildDiscoveryRover","buildColonist",...(c.crews?["buildCrew"]:[]),...(c.progress?["base"]:[])];
 const subs={habitat:"1 VP",depot:"2 VP",base:"2 VP",buildColonist:"Build Habitat"};
 const row=(type,caption,sub,resources,icon)=>`<div class="costRow">${icon??art(type,ui)}<div>${esc(caption)}${sub?`<small>${esc(sub)}</small>`:""}</div><div>${orderedResourceEntries(resources).map(([k,n])=>ui.bin({[k]:1}).repeat(n)).join("")}</div></div>`;
 return rows.map(type=>row(type,names[type],subs[type],price(type))).join("")+row("boost","Extra movement","+2 points",{O:1},discoveryImage("rover",32))+`<p>Supply exchange: ${RULES6.credits.rate} identical resources → 1 resource or Credit<br>${RULES6.credits.buy} Credits → 1 resource · ${RULES6.credits.buyLimit} times per turn${c.innovation?" (Exchange License permits additional eligible sales for Credits)":""}</p>`;
}
export function discoveryBuildPanel(s,seat,selection,ui){
 const actions=s.actions.filter(a=>discoveryBuildTypes.includes(a.type)&&(a.edge??a.vertex)===selection);
 const replace=s.actions.filter(a=>a.type==="replaceDiscoveryRover"&&a.edge===selection);
 const discard=s.actions.filter(a=>a.type==="discardDiscoveryCargo"&&a.vertex===selection);
 if(!actions.length&&!replace.length&&!discard.length)return undefined;
 if(replace.length)return group("Replace existing Rover (including its cargo)",...replace.map(a=>ui.btn(chit("rover",colors[seat],35)+(s.discovery.rovers[a.rover]?.cargo??[]).map(c=>chit(c.kind,"#d8c7b4",25)).join("")+arrow()+chit("rover",colors[seat],35),()=>ui.send(a),false,"primary","Remove "+a.rover+" and build replacement Rover"))) + ui.close();
 if(discard.length)return group("Discard cargo to free Depot capacity",...discard.map(a=>{const cargo=s.discovery.depots[a.vertex]?.cargo.find(c=>c.id===a.cargo);return ui.btn(chit(cargo?.kind,"#d8c7b4",25),()=>ui.send(a),false,"primary","Discard "+discoveryName(cargo?.kind)+" "+a.cargo);})) + ui.close();
 return actions.map(a=>`<span class="discovery-build-choice"><span>${names[a.type]}</span>${ui.bin(price(a.type),s.players[seat]?.hand)}${ui.btn(art(a.type,ui),()=>ui.send(a),false,"primary",`Build ${names[a.type]}`)}</span>`).join(divider)+ui.close();
}
export function discoveryPanel(s,seat,crew,selection,ui){
 const d=s.discovery;if(!d)return undefined;
 const actions=s.actions,legal=(type,p=()=>true)=>actions.find(a=>a.type===type&&p(a)),all=type=>actions.filter(a=>a.type===type);
 if(s.phase==="initialDepot")return "Place your Depot on a highlighted coastal vertex";
 if(s.phase==="initialHabitat")return legal("base")?"Place your Outpost on a highlighted vertex":"Place your Habitat on a highlighted vertex";
 if(s.phase==="initialRoad")return "Place your Road next to the new structure";
 if(s.phase==="initialRover")return "Place a Rover with a Colonist beside your Depot";
 if(s.phase==="freeRoad")return "Place a free Road on a highlighted edge";
 if(s.phase==="discoveryPirate")return selection?ui.takeChoices(all("discoveryPirate").filter(a=>a.tile===selection)):"Choose a highlighted tile";
 if(s.phase!=="movement")return undefined;
 const r=d.rovers[d.movement?.selected];
 if(!r||r.owner!==seat)return "Move Rovers · Choose a Rover";
 if(all("discoveryReveal").length)return "Choose a highlighted tile to explore";
 const chosenMove=legal("discoveryMove",a=>a.to===selection&&a.tribute>0);
 if(chosenMove)return group(`Pirate tribute · Pay ${chosenMove.tribute} Credit${chosenMove.tribute===1?"":"s"}`,actionIcon(ui.creditHolding(chosenMove.tribute),chosenMove,ui,"Pay Credit and move Rover"))+ui.close();
 const found=legal("discoveryFound",a=>a.vertex===selection);
 if(found)return group("Build Habitat",chit("rover",cargoColor(crew,r.owner),35),chit("colonist","#d8c7b4",25,1.5),ui.btn(discoveryImage("habitat",36),()=>ui.send(found),false,"primary","Build Habitat"))+ui.close();
 const boost=legal("discoveryBoost");
 let content=`<span class="discovery-action-group"><span class="discovery-action-label">${legal("discoveryMove")?"Move Rover · Choose a highlighted edge":r.inTransit?"Move Rover · Leave the occupied edge":"Move Rover"}</span><span class="discovery-movement-chits">${chit("rover",cargoColor(crew,r.owner),30).repeat(Math.max(0,r.remaining??0))}</span>${boost?dot+actionIcon(resourceHolding("O",1),boost,ui,"Spend one Oxygen for two additional Rover movement points"):""}</span>`;
 if(r.inTransit)return content;
 const holderR=(resolveAction,description)=>holder("rover",r.owner,r.cargo,crew,ui,resolveAction,description);
 const staticR=()=>holderR(()=>null,c=>cargoName(c.kind));
 // Adjacent own Depot cargo is always visible, even when no transfer is
 // legal. No artificial empty slots; swap only when a legal atomic quote is present.
 const edge=s.geometry?.edges?.[r.edge]??s.geometry?.edges?.get?.(r.edge);
 const near=new Set([...(edge?.ends??[]).filter(v=>d.depots[v]?.owner===seat),...all("discoveryTransfer").map(a=>a.vertex),...all("discoverySwap").map(a=>a.vertex)]);
 for(const vertex of [...near].sort()){
  const depot=d.depots[vertex];if(!depot||depot.owner!==seat)continue;
  const transfer=(from,c)=>legal("discoveryTransfer",a=>a.vertex===vertex&&a.from===from&&a.cargo===c.id),swap=legal("discoverySwap",a=>a.vertex===vertex);
  content+=divider+group("Cargo",holderR(c=>transfer("rover",c),c=>`Transfer ${discoveryName(c.kind)} to Depot`),swap?actionIcon(arrow(true),swap,ui,"Swap complete Rover and Depot cargo"):arrow(true),holder("depot",depot.owner,depot.cargo,crew,ui,c=>transfer("depot",c),c=>`Transfer ${discoveryName(c.kind)} to Rover`));
 }
 const tileGroups=(type,render)=>{
  for(const tile of [...new Set(all(type).map(a=>a.tile))].sort()){
    const l=all(type).filter(a=>a.tile===tile);if(d.sites[tile])content+=divider+render(tile,l);
  }
 };
 tileGroups("discoveryDeployCrew",(tile,l)=>group("Deploy Crew",holderR(c=>l.find(a=>a.cargo===c.id),c=>c.kind==="crew"?"Deploy Crew to Pirate Outpost":discoveryName(c.kind)),arrow(),siteDisplay(s,tile,crew,ui,()=>null,c=>`Crew · ${crew[c.owner]?.name??"Player"}`)));
 tileGroups("discoveryRecoverCrew",(tile,l)=>group("Recover Crew",siteDisplay(s,tile,crew,ui,c=>l.find(a=>a.cargo===c.id),c=>c.owner===seat?"Recover Crew to Rover":`Crew · ${crew[c.owner]?.name??"Player"}`),arrow(),staticR()));
 tileGroups("discoveryCollectMeteorite",(tile,l)=>group("Collect Meteorite",`<span class="discovery-holder">${discoveryImage("meteorite-field",40)}${actionIcon(chit("meteorite","#d8c7b4",25,1.5),l[0],ui,"Collect Meteorite")}</span>`,arrow(),staticR()));
 tileGroups("discoveryAssignCrew",(tile,l)=>group("Assign Crew",holderR(c=>l.find(a=>a.cargo===c.id),c=>c.kind==="crew"?"Assign Crew at Research Station":discoveryName(c.kind)),arrow(),siteDisplay(s,tile,crew,ui,()=>null,c=>`Crew · ${crew[c.owner]?.name??"Player"}`)));
 const delivers=all("discoveryDeliverCargo");if(delivers.length)content+=divider+group("Deliver cargo",holderR(c=>delivers.find(a=>a.cargo===c.id),c=>`Deliver ${discoveryName(c.kind)}`),arrow(),discoveryImage("mission-control",40));
 const chase=legal("discoveryChasePirate");if(chase)content+=divider+group("Chase Pirate",actionIcon(chit("pirate",cargoColor(crew,d.pirate?.owner),36),chase,ui,"Chase Pirate"));
 const finish=legal("discoveryFinishRover");if(finish)content+=ui.btn("Finish Rover",()=>ui.send(finish),false,"dismiss");
 return content;
}
