// Discovery-only SVG art and read-only layout. This module receives a public
// projection and never reconstructs a tile or cargo from a concealed pool.
import {colors} from "./art.js";
import {cargoKinds,cargoName,DISCOVERY_STYLE as S,discoveryChit,discoveryStamp,discoveryImage,discoveryName,escapeDiscovery as esc,benefitBadge,researchBenefits,researchBenefitKey} from "./discovery-art.js";
const compare=(a,b)=>a<b?-1:a>b?1:0;
const entries=x=>Object.entries(x??{}).sort(([a],[b])=>compare(a,b));
const value=(collection,key)=>collection?.get?collection.get(key):collection?.[key];
const values=collection=>collection?.values?[...collection.values()]:Object.values(collection??{});
const pos=(p,dx=0,dy=0)=>[p[0]+dx,p[1]+dy];
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const group=(p,body)=>`<g transform="translate(${p[0]} ${p[1]})">${body}</g>`;
const fillColor=(crew,id)=>crew?.[id]?.color??colors[id]??S.neutral;
const playerName=(crew,id)=>crew?.[id]?.name??`Player ${Number(id)+1}`;
const hit=(p,r,kind,description)=>`<circle cx="${p[0]}" cy="${p[1]}" r="${r}" tabindex="0" role="button" class="chit discovery-inspection" data-chit="${esc(kind)}" aria-label="${esc(description)}"/>`;
const visible=(s,id)=>s?.tiles?.some(t=>t.id===id&&t.resource!=="unknown"&&t.kind!=="unknown");
const tileBy=(graph,id)=>graph.tiles.find(t=>t.id===id);
// Same subtle outward shaftless 120-degree chevron as Logistics Hub.
export function discoveryDeliveryArrow([cx,cy],[vx,vy]){
  const dx=vx-cx,dy=vy-cy,r=Math.hypot(dx,dy);
  if(!r)return "";
  const nx=-dy/r,ny=dx/r,depth=3.5*r/90,halfspan=Math.sqrt(3)*depth,base=.8-depth/r;
  const left=[base*dx+nx*halfspan,base*dy+ny*halfspan],right=[base*dx-nx*halfspan,base*dy-ny*halfspan];
  return `M${left.join(" ")}L${[.8*dx,.8*dy].join(" ")}L${right.join(" ")}`;
}
const kindOf=site=>site?.kind==="pirate-outpost"&&site.captured?"mint":site?.kind;
const cargoList=hold=>Array.isArray(hold)?hold.filter(c=>c&&cargoKinds.includes(c.kind)).sort((a,b)=>compare(a.kind,b.kind)||compare(String(a.id??""),String(b.id??""))):[];
export const discoveryTerrain=Object.freeze({
  mint:["Mint",null,"#b18a49"],"pirate-outpost":["Pirate Outpost",null,"#6c4b40"],
  "research-station":["Research Station",null,"#758b81"],
  "mission-control":["Mission Control",null,"none"],"meteorite-field":["Meteorite Field",null,"none"]
});
export function discoverySite(s,id){
  if(!visible(s,id))return null;
  if(s.discovery?.sites?.[id])return s.discovery.sites[id];
  if(s.discoveryGeometry?.missionControl?.tile===id)return {kind:"mission-control"};
  // These annotations are expressly revealed-only. No hidden-region pool is read.
  for(const [list,kind] of [["pirateOutposts","pirate-outpost"],["meteoriteFields","meteorite-field"],["researchStations","research-station"]]){
    const item=s.discoveryGeometry?.[list]?.find(t=>t.tile===id);
    if(item)return {...item,kind};
  }
  const tile=s.tiles.find(t=>t.id===id);
  return Object.hasOwn(discoveryTerrain,tile.resource)?{kind:tile.resource,number:tile.number}:null;
}
export const discoverySiteKind=(s,id)=>kindOf(discoverySite(s,id));
function numberChit(number,id){
  if(!Number.isInteger(number)||number<2||number>12||number===7)return "";
  const dots=6-Math.abs(7-number),color=dots===5?"#a82216":"#201a18";
  return `<g class="token" data-number="${number}" data-tile="${esc(id)}"><circle r="24" fill="#fff1d0" stroke="#362423" stroke-width="2"/><g fill="${color}"><text x="0" y="3" font-size="24">${number}</text>${Array.from({length:dots},(_,i)=>`<circle cx="${(i-(dots-1)/2)*7}" cy="11" r="2.4"/>`).join("")}</g></g>`;
}
// Main tile art, using standard 108-unit resource sprite footprint. Mint
// number stays concealed until capture; no facility text labels on the map.
export function discoveryTileArt(s,id,center,point,crew,{targets=new Set()}={}){
  const site=discoverySite(s,id),kind=kindOf(site);
  if(!site||!Object.hasOwn(discoveryTerrain,kind))return null;
  let art=group(center,`<g class="discovery-facility" data-facility="${kind}" data-tile="${esc(id)}">${discoveryStamp(kind,S.siteArt)}${kind==="mint"?numberChit(site.number??s.tiles.find(t=>t.id===id)?.number,id):""}</g>`),inspections="";
  let description=discoveryName(kind);
  if(kind==="pirate-outpost")description+=" · Deploy Crew from an adjacent Rover. Capture with three committed Crew.";
  if(kind==="mint")description+=` · Produces 2 Credits per adjacent building${site.number!=null?" on "+site.number:""}.`;
  if(kind==="meteorite-field"){
    const index=Number(site.index);
    if(Number.isInteger(index)&&index>=1&&index<=6)art+=group(pos(center,0,-34),`<circle r="13" fill="#fff1d0" stroke="#362423" stroke-width="1.6"/><text y="5" font-size="16" fill="#201a18">${index}</text>`);
    description+=Number.isInteger(index)?` · Search roll ${index}.`:" · Meteorite search site.";
    if(site.meteorite){
      const p=pos(center,33,31);
      art+=group(p,`<g class="discovery-meteorite">${discoveryChit("meteorite",{radius:14.25,stroke:2,art:26})}</g>`);
      inspections+=hit(p,14.25,"meteorite","Meteorite · Collect with an adjacent empty Rover.");
    }
  }
  if(kind==="research-station"){
    const benefit=researchBenefitKey(site.benefit),b=researchBenefits[benefit];
    if(b){const p=pos(center,54,-30.6);art+=group(p,benefitBadge(benefit));inspections+=hit(p,14.4,"research-benefit",`${b.name} · ${b.description}`);description+=` · ${b.name}: ${b.description}.`;}
  }
  if(kind==="mission-control"){
    description+=" · Deliver Meteorites and Prototypes from an eligible adjacent Rover.";
    for(const v of s.discoveryGeometry?.missionControl?.vertices??[]){
      const p=point(v);if(!p)continue;
      art+=group(center,`<path class="mission-delivery-arrow" data-vertex="${esc(v)}" d="${discoveryDeliveryArrow(center,p)}" fill="none" stroke="#fff1d0" stroke-width="1.8" opacity=".55" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" aria-hidden="true"/>`);
    }
  }
  // Put the general facility hit first, so more specific badge/cargo hits
  // win where their smaller extents meet the general inspection circle.
  if(!targets.has(id))inspections=hit(center,45,kind,description)+inspections;
  const crews=Array.isArray(site.crews)?site.crews.filter(c=>Number.isInteger(c.owner)).slice().sort((a,b)=>a.owner-b.owner||compare(String(a.id??""),String(b.id??""))):[];
  if(["pirate-outpost","mint","research-station"].includes(kind)){
    for(let i=0;i<crews.length;i++){
      // Center up to three units per row; all rims remain legible. A
      // station may be visited by six players, so a second row fits inside.
      const row=Math.floor(i/3),n=Math.min(3,crews.length-row*3),col=i%3,p=pos(center,(col-(n-1)/2)*27,crews.length>3?32+row*26:43);
      const owner=crews[i].owner;
      art+=group(p,`<g class="discovery-site-crew" data-owner="${owner}">${discoveryChit("crew",{radius:S.siteCrewRadius,color:fillColor(crew,owner),stroke:S.siteCrewStroke,art:21})}</g>`);
      const count=crews.filter(c=>c.owner===owner).length;
      inspections+=hit(p,S.siteCrewRadius,"crew",`${cargoName("crew",count)} · ${playerName(crew,owner)} · ${kind==="research-station"?"Assigned":kind==="mint"?"Awaiting recovery":"Committed"}`);
    }
  }
  return {art,inspections};
}
export function discoveryDepotArt(color){return `<g class="discovery-depot">${discoveryChit("depot",{radius:S.depotRadius,color,stroke:S.depotStroke,art:S.depotArt})}</g>`;}

// Stable collision-aware cargo positioning. The candidate sequence matches
// the approved upper-right-first layout; when crowded, move the complete
// identical stack to an alternate corner or separate distinct cargo types.
// Circle constraints are in world coordinates so native and web can match.
const corners=Object.freeze([[1,-1],[-1,-1],[1,1],[-1,1]]);
function clearance(p,r,obstacles){
  return obstacles.reduce((score,o)=>score+Math.max(0,r+o.radius+1-Math.hypot(p[0]-o.at[0],p[1]-o.at[1]))**2,0);
}
// Guide articles have fixed horizontal world-space boundaries. Treat
// crossing them as higher-priority than the existing circle clearance score;
// interior cargo retains its original deterministic corner and tie-break.
const guideOverflow=(at,radius,guideEnvelope)=>guideEnvelope?Math.max(0,guideEnvelope.left-at[0]+radius)+Math.max(0,at[0]+radius-guideEnvelope.right):0;
export function layoutDiscoveryCargo(at,parentRadius,cargo,obstacles=[],guideEnvelope=null){
  cargo=cargoList(cargo);if(!cargo.length)return [];
  // A projected valid hold contains at most two physical items/two slots.
  if(cargo.length>2)return [];
  const radius=parentRadius<=S.roverRadius?S.roverCargoRadius:S.depotCargoRadius;
  const same=cargo.length===2&&cargo[0].kind===cargo[1].kind,offset=(parentRadius+radius-S.cargoTouch)/Math.sqrt(2);
  const anchor=([x,y])=>pos(at,x*offset,y*offset);
  const candidates=corners.map(c=>{
    const first=anchor(c);
    return cargo.length===1?[first]:[first,pos(first,c[0]*(same?S.identicalOffset:radius*2+S.distinctGap),0)];
  });
  if(cargo.length===2&&!same){
    // Keep distinct types at two available corners if a shared upper-right
    // superscript row would collide with nearby pieces/number discs.
    for(const a of corners)for(const b of corners)if(a!==b)candidates.push([anchor(a),anchor(b)]);
  }
  let best=candidates[0],score=Infinity,overflow=Infinity;
  for(const points of candidates){
    const excess=points.reduce((total,p)=>total+guideOverflow(p,radius+S.cargoStroke/2,guideEnvelope),0);
    let n=points.reduce((total,p)=>total+clearance(p,radius,obstacles),0);
    if(points.length===2&&!same)n+=Math.max(0,radius*2+S.distinctGap-Math.hypot(points[0][0]-points[1][0],points[0][1]-points[1][1]))**2;
    // If tied, preserve candidate ordering exactly (upper-right preference).
    if(excess<overflow-1e-9||Math.abs(excess-overflow)<=1e-9&&n<score-1e-9){best=points;score=n;overflow=excess;}
    if(excess===0&&n===0)break;
  }
  return cargo.map((c,i)=>({at:best[i],radius,kind:c.kind,id:c.id,quantity:same?2:1}));
}
export function discoveryRoverPositions(s,graph,coords,guideEnvelope=null){
  const groups=new Map();
  for(const [key,rover] of entries(s.discovery?.rovers)){
    const id=String(rover.id??key),edge=value(graph.edges,rover.edge);
    if(!edge||!Array.isArray(edge.ends)||edge.ends.length!==2)continue;
    const a=value(graph.vertices,edge.ends[0]),b=value(graph.vertices,edge.ends[1]);if(!a||!b)continue;
    if(!groups.has(rover.edge))groups.set(rover.edge,[]);
    groups.get(rover.edge).push({...rover,id});
  }
  const placed=[];
  for(const [id,rovers] of [...groups.entries()].sort(([a],[b])=>compare(a,b))){
    const edge=value(graph.edges,id),[a,b]=edge.ends.map(k=>coords(value(graph.vertices,k))),center=mid(a,b),dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1;
    const settled=rovers.filter(r=>!r.inTransit&&!r.transit).sort((a,b)=>compare(a.id,b.id));
    for(const [i,r] of settled.entries()){
      // A legal settled edge holds at most two Rovers; keep identical size
      // and upright art rather than turning the chit with road direction.
      const shift=(i-(settled.length-1)/2)*S.roverPairOffset*2;
      placed.push({...r,at:pos(center,shift*dx/d,shift*dy/d),radius:S.roverRadius});
    }
    for(const r of rovers.filter(r=>r.inTransit||r.transit).sort((a,b)=>compare(a.id,b.id))){
      const offsetX=-dy/d*32,offsetY=dx/d*32;
      let at=pos(center,offsetX,offsetY);
      // Include the transit ring (radius + 4, 2-unit stroke). On the outer
      // edge choose the opposite inward normal if the old side hits a guide.
      const other=pos(center,-offsetX,-offsetY),radius=S.roverRadius+5;
      if(guideOverflow(other,radius,guideEnvelope)<guideOverflow(at,radius,guideEnvelope)-1e-9)at=other;
      placed.push({...r,at,radius:S.roverRadius,inTransit:true});
    }
  }
  return placed;
}
export function discoveryPieceLayout(s,graph,coords,guideEnvelope=null){
  const rovers=discoveryRoverPositions(s,graph,coords,guideEnvelope);
  const depots=entries(s.discovery?.depots).filter(([key])=>!!value(graph.vertices,key)).map(([vertex,d])=>({...d,vertex,at:coords(value(graph.vertices,vertex)),radius:S.depotRadius}));
  const obstacles=values(graph.vertices).map(v=>({at:coords(v),radius:s.discovery?.depots?.[v.id]?S.depotRadius:s.buildings?.[v.id]?24:s.units?.[v.id]?22:6,vertex:v.id}));
  for(const tile of s.tiles??[]){
    const def=tileBy(graph,tile.id);if(!def||!visible(s,tile.id))continue;
    if(discoverySite(s,tile.id))obstacles.push({at:coords(def),radius:45});
    else if(tile.number)obstacles.push({at:coords(def),radius:24});
  }
  const p=s.discovery?.pirate,ptile=p?.hex&&tileBy(graph,p.hex);
  if(ptile&&visible(s,p.hex))obstacles.push({at:coords(ptile),radius:S.pirateRadius});
  for(const rover of rovers)obstacles.push({at:rover.at,radius:rover.radius,rover:rover.id});
  const all=[...rovers,...depots];
  for(const holder of all){
    const other=obstacles.filter(o=>holder.vertex?o.vertex!==holder.vertex:o.rover!==holder.id);
    holder.cargoLayout=layoutDiscoveryCargo(holder.at,holder.radius,holder.cargo,other,guideEnvelope);
    for(const c of holder.cargoLayout)obstacles.push({at:c.at,radius:c.radius});
  }
  return {rovers,depots};
}
// Append after the existing board artwork, not as routes: each mobile unit
// owns an independent hit target by stable piece ID. Cargo is always a
// question-mark inspection hit, never a player-hand card.
export function discoveryOverlay(s,crew,graph,coords,{seat=null,selection="",canSelectRover=null,include=null,targets=new Set(),guideEnvelope=null}={}){
  if(!s.discovery)return {art:"",hits:"",inspections:""};
  const {rovers,depots}=discoveryPieceLayout(s,graph,coords,guideEnvelope);
  let art="",hits="",inspections="";
  const p=s.discovery.pirate;
  if(p){
    const tile=tileBy(graph,p.hex),frame=s.discoveryGeometry?.pirateFrame;
    const at=tile&&visible(s,p.hex)?coords(tile):(p.hex===null||p.hex==="frame")&&Array.isArray(frame)?coords({x:frame[0],y:frame[1]}):null;
    if(at){
      art+=group(at,`<g class="discovery-pirate" data-owner="${esc(p.owner??"")}">${discoveryChit("pirate",{radius:S.pirateRadius,color:p.owner==null?S.neutral:fillColor(crew,p.owner),stroke:S.pirateStroke,art:S.pirateArt})}</g>`);
      include?.(at,S.pirateRadius,S.pirateRadius);
      // A tile currently legal for pirate placement/chase must remain
      // selectable as a hex. Otherwise provide a question-mark inspection.
      if(!s.actions?.some(a=>a.tile===p.hex&&["pirate","discoveryPirate"].includes(a.type)))inspections+=hit(at,S.pirateRadius,"pirate",`Space Pirate${p.owner==null?"":" · "+playerName(crew,p.owner)}`);
    }
  }
  for(const rover of rovers){
    const color=fillColor(crew,rover.owner),r=rover.radius;
    art+=group(rover.at,`<g class="discovery-rover${rover.inTransit?" in-transit":""}" data-rover="${esc(rover.id)}" data-edge="${esc(rover.edge)}"${rover.inTransit?' opacity=".72"':""}>${discoveryChit("rover",{radius:r,color,stroke:S.roverStroke,art:S.roverArt})}${rover.inTransit?`<circle r="${r+4}" fill="none" stroke="${esc(color)}" stroke-width="2" stroke-dasharray="3 3"/>`:""}${selection===rover.id?`<circle r="${r+4}" fill="none" stroke="#fff" stroke-width="2"/>`:""}</g>`);
    include?.(rover.at,r+4,r+4);
    const label=`Rover · ${playerName(crew,rover.owner)}${rover.inTransit?" · In transit":""}`;
    const selectable=seat===rover.owner&&(canSelectRover?canSelectRover(rover):s.actions?.some(a=>a.rover===rover.id||a.roverId===rover.id||a.target===rover.id)||s.discovery.movement?.selected===rover.id);
    if(selectable)hits+=`<circle cx="${rover.at[0]}" cy="${rover.at[1]}" r="${r+1.5}" tabindex="0" role="button" data-id="${esc(rover.id)}" aria-label="${esc(label)}" class="discovery-rover-target legal${selection===rover.id?" selected":""}"/>`;
    else if(!targets.has(rover.edge))inspections+=hit(rover.at,r,"rover",label);
  }
  for(const holder of [...rovers,...depots])for(const c of holder.cargoLayout){
    art+=group(c.at,`<g class="discovery-cargo" data-cargo-kind="${esc(c.kind)}">${discoveryChit(c.kind,{radius:c.radius,stroke:S.cargoStroke,art:c.radius*S.cargoArtRatio})}</g>`);
    include?.(c.at,c.radius,c.radius);
    inspections+=hit(c.at,c.radius,c.kind,`${cargoName(c.kind,c.quantity)} · ${holder.vertex?"Depot":"Rover"} · ${playerName(crew,holder.owner)}`);
  }
  return {art,hits,inspections};
}

export const missionTrackStyle=Object.freeze({width:252,rowPitch:15,x0:5,x1:247,radius:4.7,baseStroke:2,progressStroke:2.6,tickHalf:2.5,tickStroke:.8,base:"#4d616b",doneTick:"#a2acb0",todoTick:"#79878e",complete:"#f5e5d7"});
const missionLabels=Object.freeze({liberation:{name:"Liberation",art:"pirate-outpost",color:"#f3c782"},recovery:{name:"Recovery",art:"meteorite",color:"#9ed9f0"},innovation:{name:"Innovation",art:"prototype",color:"#a5ddb3"}});
export function missionLane(progress,steps,color){
  if(!Number.isInteger(steps)||steps<1||steps>32)return "";
  progress=Math.max(0,Math.min(steps,Math.floor(progress)||0));const x=missionTrackStyle.x0,x1=missionTrackStyle.x1,y=missionTrackStyle.rowPitch/2,dx=x1-x,done=x+dx*progress/steps;
  return `<svg class="discovery-mission-lane" aria-label="${progress} of ${steps} completed" role="img" viewBox="0 0 ${missionTrackStyle.width} ${missionTrackStyle.rowPitch}" width="${missionTrackStyle.width}" height="${missionTrackStyle.rowPitch}" preserveAspectRatio="xMidYMid meet" style="display:block;width:${missionTrackStyle.width}px;max-width:100%;height:${missionTrackStyle.rowPitch}px;margin:auto;overflow:visible"><path d="M${x} ${y}H${x1}" stroke="${missionTrackStyle.base}" stroke-width="2"/>${progress?`<path class="mission-lane-progress" d="M${x} ${y}H${done}" stroke="${esc(color)}" stroke-width="2.6"/>`:""}${Array.from({length:steps},(_,i)=>{const p=x+dx*(i+1)/steps;return `<path class="mission-lane-tick" d="M${p} ${y-2.5}v5" stroke="${i<progress?missionTrackStyle.doneTick:missionTrackStyle.todoTick}" stroke-width=".8"/>`;}).join("")}<circle class="mission-lane-start" cx="${x}" cy="${y}" r="4.7" fill="${esc(color)}"/>${progress===steps?`<circle class="mission-lane-complete" cx="${x1}" cy="${y}" r="4.7" fill="${esc(color)}" stroke="${missionTrackStyle.complete}" stroke-width="1"/>`:""}</svg>`;
}
// Independent lanes, no numbers/leader star/names/score column. The public
// player's asset panel separately owns the rule-derived mission VP breakdown.
export function missionProgressGuide(s,crew){
  let html="";
  for(const [key,m] of Object.entries(missionLabels)){
    const track=s.discovery?.missions?.[key];if(!track||!Array.isArray(track.positions))continue;
    const steps=Number(track.steps);if(!Number.isInteger(steps)||steps<1||steps>32)continue;
    html+=`<section class="track discovery-mission-track" data-mission="${key}" style="padding:8px;border:1px solid #9b815f;border-radius:9px;background:#182a35;margin:8px 0"><header style="display:flex;align-items:center;gap:7px;margin:0 0 4px;font-size:14px;font-weight:750;color:${m.color}">${discoveryImage(m.art,23)}${m.name}</header>${track.positions.map((progress,i)=>missionLane(progress,steps,fillColor(crew,i))).join("")}</section>`;
  }
  return html;
}
