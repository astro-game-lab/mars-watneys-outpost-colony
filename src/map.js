import {countLabel} from "./count-label.js";
import {usesProgress,v4Spec} from "./v4-profiles.js";
import {helmet,wall,baseArt,pretty,marauderArt,marauderCount} from "./advanced.js";
import {projects} from "./rules/projects.js";
import {prosperity,caps5} from "./prosperity-profiles.js";
import {discovery,caps6} from "./discovery-profiles.js";
import {discoverySiteKind,discoveryTerrain,discoveryTileArt,discoveryDepotArt,discoveryOverlay} from "./discovery-render.js";
import { geometry, frontier, customGraph } from "./rules/frontier.js";
import { boardFor, structureLabel } from "./rules/world.js";
import { colors, terrains, resourceFile, sprite } from "./art.js";


const mid = ([x, y], [a, b]) => [(x + a) / 2, (y + b) / 2];
const group = ([x, y], html) =>
  '<g transform="translate(' + x + " " + y + ')">' + html + "</g>";
const stamp = (file, size, offsetY = 0) =>
  `<image data-art="${file}" href="${sprite(file)}" x="${-size / 2}" y="${offsetY - size / 2}" width="${size}" height="${size}"/>`;
// Fixed outward starting routes for a Logistics Hub. These arrows sit
// beyond the facility artwork, entirely inside the hex. Their orientation
// is taken from the public origin corner rather than a hard-coded angle.
export function carrierOriginPath([cx,cy],[vx,vy]){
  const dx=vx-cx,dy=vy-cy,r=Math.hypot(dx,dy);
  const nx=-dy/r,ny=dx/r;
  const depth=3.5*r/90,halfspan=Math.sqrt(3)*depth,base=.8-depth/r;
  const tip=[.8*dx,.8*dy];
  const left=[base*dx+nx*halfspan,base*dy+ny*halfspan],right=[base*dx-nx*halfspan,base*dy-ny*halfspan];
  return `M${left.join(" ")}L${tip.join(" ")}L${right.join(" ")}`;
}
const frontierTerrain = {
  barren:terrains.B, open:["Open terrain",null,"none"],
  unknown:["Unknown terrain",null,"white"], hub:["Resource hub",null,"#cd963e"],
};
// Scenario capability, not the current filtered legal list, defines whether
// a player must choose a pirate. Fair theft and a Guardian chase may disable
// one of the two choices without turning the scenario into a single-pirate one.
export function dualPirateChoice(s){
  if(s.phase!=="pirate"||s.fleet)return false;
  const caps=s.version===4?v4Spec(s.config)?.capabilities:caps5(s);
  if(caps)return !!(caps.landPirate&&caps.travelPirate);
  return s.version===2&&!s.projects;
}
export function pirateMoveActions(s,piece=""){
  const dual=dualPirateChoice(s);
  return s.actions.filter(a=>a.type==="pirate"&&(!dual||!!piece&&a.piece===piece));
}
const oldFog=new WeakMap();
// This decorative route is not part of the playable graph. Eight positions
// represent exactly seven advances of one hex-edge length. The last position
// is the apex of an unused coastal triangle, at the adjacent virtual hex centre.
const marauderRoutes=new Map();
export function marauderRoute(graph, stations, expanded=false) {
  if(expanded)return dominionRaidRoute(graph,stations);
  const large=graph.tiles.length===30, key=large+":"+stations.map(s=>s.edge).sort().join("|");
  if(marauderRoutes.has(key))return marauderRoutes.get(key);
  const preferred=[[-6,-4],[-6,-2],[-7,-1],[-7,1],[-6,2],[-6,4],[-5,5],[-4,6]]
    .map(([x,y])=>[x-(large?1:0),y]);
  const xy=([x,y])=>[x*45*Math.sqrt(3),y*45];
  const lattice=p=>[Math.round(p[0]/(45*Math.sqrt(3))),Math.round(p[1]/45)];
  const coord=v=>xy([v.x,v.y]);
  const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const lineDistance=(q,a,b)=>{
    const [x,y]=a,[u,v]=b,[qx,qy]=q,dx=u-x,dy=v-y;
    const t=Math.max(0,Math.min(1,((qx-x)*dx+(qy-y)*dy)/(dx*dx+dy*dy)));
    return Math.hypot(qx-x-t*dx,qy-y-t*dy);
  };
  const stationIds=new Set(stations.map(s=>s.edge));
  const outward=edge=>{
    const [a,b]=edge.ends.map(id=>coord(graph.vertices.get(id)));
    const [x,y]=mid(a,b), dx=b[0]-a[0],dy=b[1]-a[1],sign=Math.sign(x*dy-y*dx);
    const tip=[x+sign*dy*Math.sqrt(3)/2,y-sign*dx*Math.sqrt(3)/2];
    const pad=Math.abs(x)>Math.abs(y)?[tip[0]+Math.sign(x)*72,tip[1]-9]:
      [tip[0],tip[1]+Math.sign(y)*66-9];
    return {a,b,tip,pad};
  };
  // Resolve decorative pads independently of the rates and triangles. If a
  // pad occupies an edge of the desired track, tuck it a little farther out
  // from its station. It remains on the same outward axis.
  const stationArt=stations.map(({edge})=>({edge,...outward(graph.edges.get(edge))})).sort((a,b)=>a.edge.localeCompare(b.edge));
  const obstruction=stationArt.map(({tip})=>({at:tip,r:18}));
  const real=[...graph.vertices.values()].map(coord);
  const playable=new Set([...graph.vertices.values()].map(v=>String([v.x,v.y])));
  const tiles=new Set(graph.tiles.map(t=>String([t.x,t.y])));
  // Build only the external hex-edge lattice. The playable board is not
  // modified, and all route stops except the final apex are lattice vertices.
  const links=new Map(), offsets=[[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]];
  const parity=(graph.tiles[0].x-graph.tiles[0].y/3)&1;
  for(let r=-6;r<=6;r++)for(let x=-13;x<=0;x++){
    if(((x-r)&1)!==parity||tiles.has(String([x,3*r])))continue;
    const corners=offsets.map(([dx,dy])=>[x+dx,3*r+dy]);
    for(let i=0;i<6;i++){
      const p=corners[i],q=corners[(i+1)%6];
      for(const [a,b] of [[p,q],[q,p]]){
        const k=String(a);if(!links.has(k))links.set(k,new Map());
        links.get(k).set(String(b),b);
      }
    }
  }
  const maxY=Math.max(...graph.tiles.map(t=>Math.abs(t.y)))+2;
  const clearStop=(p,margin=28)=>p[0]<0&&Math.abs(p[1])<=maxY&&!playable.has(String(p))&&
    real.every(q=>near(xy(p),q)>=48)&&obstruction.every(({at,r})=>near(xy(p),at)>=r+margin);
  const clearLink=(a,b)=>obstruction.every(({at,r})=>lineDistance(at,xy(a),xy(b))>=r+5);
  function resolvePads(path){
    const stops=path.map(xy), shifts={}, placed=[];
    let cost=0;
    for(const station of stationArt){
      const {edge,tip,pad}=station;
      const dx=pad[0]-tip[0],dy=pad[1]-tip[1]+9;
      const norm=Math.hypot(dx,dy),axis=[dx/norm,dy/norm];
      let chosen;
      for(let n=0;n<=48;n+=6){
        const at=[pad[0]+axis[0]*n,pad[1]+axis[1]*n];
        if(stops.some(p=>near(at,p)<50)||stops.slice(1).some((p,i)=>lineDistance(at,p,stops[i])<30))continue;
        if(real.some(q=>near(at,q)<40)||stationArt.some(q=>near(at,q.tip)<43)||
          placed.some(q=>near(at,q)<45)||stationArt.some(q=>q.edge!==edge&&near(at,q.pad)<45))continue;
        chosen={at,n};break;
      }
      if(!chosen)return null;
      placed.push(chosen.at);cost+=chosen.n/90;
      if(chosen.n)shifts[edge]=chosen.at;
    }
    return {shifts,cost};
  }
  let best,score=Infinity;
  function search(path,cost,edge){
    if(cost>=score)return;
    if(path.length===8){
      if(path[0][1]<=path.at(-1)[1]-3&&clearStop(path[0],30)){
        const pads=resolvePads(path);
        if(pads&&cost+pads.cost<score){
          best={stops:path,edge:edge.id,pads:pads.shifts};score=cost+pads.cost;
        }
      }
      return;
    }
    const i=7-path.length, from=path[0];
    for(const p of links.get(String(from))?.values()??[]){
      if(path.some(q=>String(q)===String(p))||!clearStop(p)||!clearLink(p,from))continue;
      // Favor the approved board-parallel route and a downward journey;
      // a small bend may be necessary to pass a station pad.
      const delta=near(xy(p),xy(preferred[i]))/90;
      search([p,...path],cost+delta*delta+(p[1]>from[1]?2:0),edge);
    }
  }
  for(const edge of graph.edges.values()){
    if(edge.tiles.length!==1||stationIds.has(edge.id))continue;
    const {a,b,tip}=outward(edge), end=lattice(tip);
    if(end[0]>=-2||end[1]<0||Math.abs(end[1])>maxY||!clearStop(end))continue;
    const delta=near(tip,xy(preferred[7]))/90;
    for(const [dx,dy] of offsets){
      const p=[end[0]+dx,end[1]+dy];
      if(!links.has(String(p))||!clearStop(p)||!clearLink(p,end))continue;
      if(lineDistance(xy(p),a,b)<30)continue;
      const d=near(xy(p),xy(preferred[6]))/90;
      search([p,end],4*delta*delta+d*d+(p[1]>end[1]?3:0),edge);
    }
  }
  if(!best)throw Error("No unobstructed Marauder edge route");
  if(marauderRoutes.size>=64)marauderRoutes.clear();
  const value=Object.freeze({edge:best.edge,stops:Object.freeze(best.stops.map(Object.freeze)),pads:Object.freeze(Object.fromEntries(Object.entries(best.pads).map(([k,v])=>[k,Object.freeze(v)])))});
  marauderRoutes.set(key,value);
  return value;
}
// Decorative path follows the external lattice of the actual scenario.
// Only the destination meets the map; every step is exactly 90 world units.
export function dominionRaidRoute(graph,stations){
  const key="v4:"+graph.tiles.map(t=>t.id).join(";")+":"+stations.map(s=>s.edge).sort().join(";");
  if(marauderRoutes.has(key))return marauderRoutes.get(key);
  const xy=([x,y])=>[x*45*Math.sqrt(3),y*45], coord=v=>[v.x,v.y];
  const vertices=[...graph.vertices.values()].map(coord);
  const tiles=graph.tiles.map(coord);
  const minX=Math.min(...vertices.map(p=>p[0])), maxX=Math.max(...vertices.map(p=>p[0]));
  const minY=Math.min(...vertices.map(p=>p[1])), maxY=Math.max(...vertices.map(p=>p[1]));
  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  const offsets=[[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]];
  const distance=(a,b)=>Math.hypot((a[0]-b[0])*45*Math.sqrt(3),(a[1]-b[1])*45);
  const nearest=(p,list)=>Math.min(...list.map(q=>distance(p,q)));
  const stationsSet=new Set(stations.map(s=>s.edge));
  const apex=(e)=>{
    const [a,b]=e.ends.map(v=>coord(graph.vertices.get(v)));
    const ground=coord(graph.tiles.find(t=>t.id===e.tiles[0]));
    return [Math.round(a[0]+b[0]-ground[0]),Math.round(a[1]+b[1]-ground[1])];
  };
  const stationTips=stations.map(s=>apex(graph.edges.get(s.edge)));
  const links=new Map(),occupied=new Set(tiles.map(String));
  const parity=(tiles[0][0]-tiles[0][1]/3)&1;
  for(let row=Math.floor(minY/3)-4;row<=Math.ceil(maxY/3)+4;row++)
    for(let x=minX-8;x<=Math.ceil(centerX);x++){
      if(((x-row)&1)!==parity||occupied.has(String([x,3*row])))continue;
      const corners=offsets.map(([dx,dy])=>[x+dx,row*3+dy]);
      for(let i=0;i<6;i++)for(const [a,b] of [[corners[i],corners[(i+1)%6]],[corners[(i+1)%6],corners[i]]]){
        const k=String(a);if(!links.has(k))links.set(k,new Map());links.get(k).set(String(b),b);
      }
    }
  const clear=p=>p[0]<centerX&&nearest(p,vertices)>=48&&nearest(p,tiles)>=80&&nearest(p,stationTips)>=52;
  let best,score=Infinity;
  function search(path,edge,cost){
    if(cost>=score)return;
    if(path.length===8){best={edge:edge.id,stops:path,pads:{}};score=cost;return;}
    const from=path[0];
    const choices=path.length===1?offsets.map(([x,y])=>[from[0]+x,from[1]+y]):[...links.get(String(from))?.values()??[]];
    for(const p of choices){
      if(!links.has(String(p))||!clear(p)||path.some(q=>String(q)===String(p)))continue;
      const height=Math.max(0,minY-p[1],p[1]-maxY);
      const gap=Math.abs(p[0]-minX+1);
      search([p,...path],edge,cost+gap*.7+height*3+(p[1]>from[1]?1:0));
    }
  }
  for(const e of graph.edges.values()){
    if(e.tiles.length!==1||stationsSet.has(e.id))continue;
    const end=apex(e);
    if(end[0]>=centerX||!clear(end))continue;
    search([end],e,Math.abs(end[0]-minX)+Math.abs(end[1]-centerY-3)*.3);
  }
  if(!best)throw Error("No unobstructed Dominion raid route");
  if(marauderRoutes.size>=64)marauderRoutes.clear();
  marauderRoutes.set(key,best);return best;
}
export function renderMap(map, s, crew, selection, landing, seat, mode="", raidArrival=false) {
  const fixture=customGraph(s)?(s.geometry??geometry(s)):null;
  const p5=prosperity(s)?s.prosperityGeometry:null,p6=discovery(s)?s.discoveryGeometry:null;
  const raid=usesProgress(s)&&(!p5||caps5(s).raid)&&(!p6||caps6(s).raid);
  const previous=oldFog.get(map);
  const fog=new Set();
  let dx=0,dy=0;
  if(fixture){
    dx=(fixture.bounds.x[0]+fixture.bounds.x[1])/2;
    dy=(fixture.bounds.y[0]+fixture.bounds.y[1])/2;
  }
  const coords=p=>[(p.x-dx)*45*Math.sqrt(3),(p.y-dy)*45];
  const { graph, edges } = fixture ? {
    graph:{tiles:fixture.tiles,vertices:new Map(Object.entries(fixture.vertices)),
      edges:new Map(Object.entries(fixture.edges))},edges:Object.values(fixture.edges)
  }:boardFor(s.config.seats);
  const point = (id) => coords(graph.vertices.get(id));
  // Reserve room for the rate, pad and ship, including on the far rim.
  const bounds = { x: 605, y: 560 };
  // Discovery guide positions belong to the fixed board, not the current
  // piece bounding box. Keep the separate pan envelope for mobile pieces.
  const discoveryGuideBounds=p6?{left:Infinity,right:-Infinity}:null;
  function includeGuide([x],rx=0){
    if(!discoveryGuideBounds)return;
    discoveryGuideBounds.left=Math.min(discoveryGuideBounds.left,x-rx);
    discoveryGuideBounds.right=Math.max(discoveryGuideBounds.right,x+rx);
  }
  function include([x, y], rx, ry) {
    bounds.x = Math.max(bounds.x, Math.abs(x) + rx + 24);
    bounds.y = Math.max(bounds.y, Math.abs(y) + ry + 68);
  }
  for (const v of graph.vertices.values()){
    const at=coords(v);include(at,30,30);includeGuide(at);
  }
  // The parked Pirate remains reachable even while currently on a hex.
  if(p6?.pirateFrame){
    const [x,y]=p6.pirateFrame;include(coords({x,y}),24,24);
  }
  const actions=s.phase==="pirate"&&!s.fleet?pirateMoveActions(s,mode.startsWith("piece-")?mode.slice(6):""):s.actions;
  const targets = new Set(actions.flatMap(a=>{
    if(p6&&a.type==="discoveryMove")return [a.to];
    if(p6&&a.type==="discoverySelectRover")return [a.rover];
    if(p5&&a.type==="freightMove")return [a.to];
    if(p5&&a.type==="invasionMove")return [a.from,a.to];
    if(p5&&a.type==="invasionRelocate")return [a.from,a.tile];
    if((p5||p6)&&a.type==="sampleRedeem"&&["road","movement"].includes(a.reward)&&mode!=="samplePay")return [];
    if(mode==="deploy")return a.type==="deploy"?[a.vertex]:[];
    if(mode==="march")return a.type==="relocate"&&a.vertex===selection?[a.to]:[];
    if(mode==="claimBase")return a.type==="develop"&&a.track===selection?[a.vertex]:[];
    if(a.type==="guardian"&&s.outbreak&&mode!=="clearSentinel")return [];
    if(a.type==="progressChoose"||a.type==="choose"||a.type==="effectChoose"){
      const parts=String(a.target).split("|");
      if(mode==="progressDevelop")return parts[0]===selection?[parts[1]]:[];
      if((s.version===4||p5||p6)&&parts.length===2&&/^(?:e|v|t)/.test(parts[1]))return [parts[1]];
      if(["research","commerce","security"].includes(parts[0]))return [];
      return [parts[0]];
    }
    if(mode==="relocate") return a.from===selection?[a.edge]:[];
    if(a.type==="moveRover") return [a.from];
    return [a.edge || a.vertex || a.tile];
  }));
  const sentinel=(r,count)=>'<circle r="'+r+'" fill="#101a22" stroke="#b7bec2" stroke-width="2"/>'+stamp("assets/sentinel.svg",r*1.9)+(count?'<g transform="translate('+r*.72+' '+r*.72+')"><circle r="11" fill="#0e1a24" stroke="#ffc78c" stroke-width="1.5"/><text y="5" font-size="15" fill="white">'+count+'</text></g>':"");
  let inspections="",facilityChits="";
  function inspectTarget([x,y],kind,description,r=20){
    inspections+=`<circle cx="${x}" cy="${y}" r="${r}" tabindex="0" role="button" class="chit" data-chit="${kind}" aria-label="${description}"/>`;
  }
  // Keep the centre and full radius of a legal placement free for play.
  const offset=([x,y],dx,dy)=>[x+dx,y+dy];
  const target = (id, name) => {
    if(seat===null)return `tabindex="0" role="button" data-id="${id}" aria-label="${name}" class="passive"`;
    const owner = s.buildings[id]?.owner ?? s.roads[id] ?? s.rovers?.[id];
    if (
      s.buildings[id]?.owner === null ||
      (owner !== undefined && owner !== seat && !targets.has(id))
    )
      return `role="img" data-id="${id}" aria-label="${name}" class="passive"`;
    return (
      'tabindex="0" role="button" data-id="' +
      id +
      '" aria-label="' +
      name +
      '" class="' +
      (targets.has(id) ? "legal " : "") +
      (selection === id ? "selected" : "") +
      '"'
    );
  };
  const markerRadius = (piece) => (["base","depot"].includes(piece.kind) ? 24 : 21);
  // Stop at the outside edge of the two-unit half-stroke. Do not rely on
  // the marker or the sprite being opaque to hide the end of the dash.
  const boundary = ({ ends }) => {
    const positions = ends.map(point);
    return (
      "M" +
      ends
        .map((v, i) => {
          const a = positions[i],
            b = positions[1 - i],
            piece = s.buildings[v];
          if (!piece) return a;
          const ratio =
            (markerRadius(piece) + 2) / Math.hypot(b[0] - a[0], b[1] - a[1]);
          return a.map((value, axis) => value + (b[axis] - value) * ratio);
        })
        .join("L")
    );
  };
  const borders = new Map();
  let fills = "",
    art = "",
    hits = "",raidLayout;
  if(raid){
    const {stops,edge}=raidLayout=marauderRoute(graph,s.stations,s.version===4||!!p5||!!p6);
    const route=stops.map(([x,y])=>coords({x,y}));
    const end=route.at(-1), [a,b]=graph.edges.get(edge).ends.map(point);
    const xmin=Math.min(...route.map(p=>p[0]))-28,xmax=Math.max(...route.map(p=>p[0]))+28;
    const ymin=Math.min(...route.map(p=>p[1]))-28,ymax=Math.max(...route.map(p=>p[1]))+28;
    // Stable footprint includes the Marauder at any stop, independent of the
    // currently occupied position (and therefore of the guide/camera bounds).
    const envelope='<rect class="raid-envelope" x="'+xmin+'" y="'+ymin+'" width="'+(xmax-xmin)+'" height="'+(ymax-ymin)+'" stroke="none" fill="none"/>';
    fills+='<g class="raid-route" stroke="#ffd2a3" fill="none">'+envelope+
      '<polygon class="raid-arrival" points="'+[a,end,b].join(" ")+'" fill="#926144" stroke="#ffcc92" stroke-width="2"/>'+
      '<polyline points="'+route.join(" ")+'" stroke="#38292a" stroke-dasharray="2 8" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>'+
      '<polyline points="'+route.join(" ")+'" stroke-dasharray="2 8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+
      route.map((p)=>{
        include(p,28,28);includeGuide(p,28);
        return group(p,'<circle class="raid-stop" r="5" stroke-width="2.5" fill="#ffd2a3"/>');
      }).join("")+
      group([(a[0]+end[0]+b[0])/3,(a[1]+end[1]+b[1])/3],
        '<g class="raid-arrival-marker" style="filter:grayscale(1)" aria-hidden="true">'+stamp("assets/marauder.webp",fixture?25:36)+'</g>')+'</g>';
    art+=group(route[raidArrival?7:s.raid.position],'<g class="marauder" role="img" aria-label="Marauder">'+marauderArt()+'</g>');
  }
  for(const [piece,[x,row]] of Object.entries(fixture?.frame??{})){
    if((piece==="travel"?s.travel:s.pirate)!=="frame")continue;
    const at=coords({x,y:row*3});
    include(at,30,30);
    art+=group(at,'<g role="img" aria-label="'+piece+' Pirate on frame" class="frame-pirate">'+
      '<circle r="24" fill="#101a22" stroke="#a6abb1" stroke-width="2"/>'+
      stamp(piece==="travel"?"assets/travel.svg":"assets/pirate-a-helmet.svg",42)+"</g>");
  }
  if(s.fleet){
    // Same marker sequence and wrap as convoy(). Endpoint styles denote order only.
    const stops=fixture.markers.filter(m=>m.type==="convoy")
      .map(m=>coords(graph.tiles.find(t=>t.id===m.at)));
    fixture.markers.filter(m=>m.type==="convoy").forEach((m,i)=>
      inspectTarget(stops[i],"convoy","Space Pirate · Moves by the lower die. "+(m.skip?"No raid here.":"Raids adjacent buildings."),16));
    const path="M"+stops.join(" L")+" Z";
    art+='<g class="convoy-route" fill="#fff1d0" stroke="#14202b" stroke-width="2">'+
      [5,3].map(w=>`<path d="${path}" fill="none" stroke="${w===5?"#14202b":"#fff1d0"}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="0.1 9"/>`).join("")+
      stops.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i===0||i===stops.length-1?9:5}" ${i===stops.length-1?'fill="#14202b" stroke="#fff1d0" stroke-width="3"':""}/>`).join("")+"</g>";
  }
  s.tiles.forEach(({ id, number: chit, resource: k }, i) => {
    const number=k==="unknown"?null:chit;
    const t = graph.tiles[i],
      points = t.corners.map(point).join(" ");
    const special=p6?discoverySiteKind(s,id):null;
    const [terrain, , color] = (special?discoveryTerrain[special]:null) ?? terrains[k] ?? frontierTerrain[k] ?? discoveryTerrain[k] ?? frontierTerrain.open;
    const poly = '<polygon points="' + points + '" ';
    const invaded=s.invasion?.occupation[id]??0, infected=s.outbreak?.occupied[id]??0, dry=s.pipeline&&!s.pipeline.complete&&s.pipeline.dry.includes(id);
    const blocked = !p6&&(s.pirate === id || s.travel===id);
    if(k==="hub")inspectTarget(coords(t),"hub",seat===null?"Resource hub · Linked player chooses a resource when this tile produces.":"Resource hub · Choose the resource you receive when this tile produces.",24);
    const name = [terrain, number, blocked ? "Space Pirate" : ""]
      .filter(Boolean)
      .join(" ");
    const dots = 6 - Math.abs(7 - number);
    const marker = blocked
      ? '<g class="pirate-marker"><circle r="24" fill="#000" stroke="#a6abb1" stroke-width="2"/>' +
        stamp(!s.fleet&&s.travel===id?"assets/travel.svg":"assets/pirate-a-helmet.svg", 42) +
        "</g>"
      : `<circle cx="0" r="24" fill="#fff1d0" stroke="#362423" stroke-width="2"/>
        <g fill="${dots === 5 ? "#a82216" : "#000000"}">
          <text x="0" y="3" font-size="24">${number}</text>
          ${Array.from(
            { length: dots },
            (_, j) =>
              `<circle cx="${(j - (dots - 1) / 2) * 7}" cy="11" r="2.4"/>`,
          ).join("")}
        </g>`;
    const token = number
      ? group([0, 0], stamp(k==="hub"?"assets/hub.svg":resourceFile(k), 108)) +
        `<g class="token" data-number="${number}" data-tile="${id}">${marker}</g>`
      : blocked
        ? marker
        : "";
    fills += poly + `class="terrain" fill="${color}" fill-opacity=".5"/>`;
    if(k==="unknown") fog.add(id);
    const unnumbered=s.productionNumbers&&["P","M","O","F","W"].includes(k)&&number===null;
    if(!special)art += group(coords(t), (infected||invaded>=3||dry||unnumbered?'<g opacity=".48">':"")+
      (unnumbered?stamp(resourceFile(k),108):token)+(infected||invaded>=3||dry||unnumbered?"</g>":""));
    if(p6&&special){const d=discoveryTileArt(s,id,coords(t),point,crew,{targets});if(d){art+=d.art;inspections+=d.inspections;}}
    if(p6?.surveyBasins?.some(b=>b.id===id)){
      const numbers=p6.surveyBasins.find(b=>b.id===id).numbers;
      art+=group(coords(t),stamp("assets/prosperity/survey-basin.png",108)+numbers.map((n,i)=>group([(i-(numbers.length-1)/2)*27,-40],'<circle r="12" fill="#fff1d0" stroke="#362423" stroke-width="1.5"/><text y="5" font-size="15" fill="#221e1b">'+n+'</text>')).join(""));
      inspectTarget(coords(t),"survey-basin","Survey Basin · Rolls "+numbers.join(", ")+" produce Samples",45);
    }
    if(p5){
      const facility=p5.facilitySites?.[id]?.type||(p5.logisticsHubs?.includes(id)?"logistics":p5.guardianPosts?.includes(id)?"guardian-post":p5.surveyBasins?.some(b=>b.id===id)?"survey-basin":null);
      const names={mine:"Mine",foundry:"Foundry",assembly:"Assembly Plant",logistics:"Logistics Hub","guardian-post":"Guardian Post","survey-basin":"Survey Basin"};
      if(facility){
        const name=names[facility],small=!!p5.facilitySites?.[id];
        const body=small?'<circle r="24" fill="#182632" stroke="#d4b9a5" stroke-width="2"/>'+stamp("assets/prosperity/"+facility+".png",42):stamp("assets/prosperity/"+facility+".png",108);
        const piece=group(coords(t),'<g class="prosperity-facility" data-facility="'+facility+'">'+body+'</g>');
        if(small)facilityChits+=piece;else art+=piece;
        if(facility==="logistics"){
          const center=coords(t);
          for(const o of p5.carrierOrigins.filter(origin=>origin.hub===id)){
            art+=group(center,`<path class="carrier-origin-arrow" data-hub="${o.hub}" data-edge="${o.edge}" data-from="${o.from}" data-to="${o.to}" d="${carrierOriginPath(center,point(o.from))}" fill="none" stroke="#fff1d0" stroke-width="1.8" opacity=".55" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" aria-hidden="true"/>`);
          }
        }
        if(facility==="survey-basin"){
          const numbers=p5.surveyBasins.find(x=>x.id===id).numbers;
          art+=group(coords(t),numbers.map((n,i)=>group([(i-(numbers.length-1)/2)*27,-40],'<circle r="12" fill="#fff1d0" stroke="#362423" stroke-width="1.5"/><text y="5" font-size="15" fill="#221e1b">'+n+'</text>')).join(""));
        }
        if(!targets.has(p5.facilitySites?.[id]?.center))inspectTarget(coords(t),facility,name+" · "+(facility==="survey-basin"?"Samples on "+p5.surveyBasins.find(x=>x.id===id).numbers.join(", "):facility==="logistics"?"Carrier route origin":facility==="guardian-post"?"Guardian deployment facility":"Hauler cargo pickup or delivery"),small?24:45);
      }
      if(p5.extraRolls?.[id]?.length){
        art+=group(offset(coords(t),31,-26),'<circle r="13" fill="#fff1d0" stroke="#362423" stroke-width="1.5"/><text y="5" font-size="16" fill="#221e1b">'+p5.extraRolls[id][0]+'</text>');
      }
      if(invaded){
        const at=offset(coords(t),42,-31);
        art+=group(at,'<g class="invasion-marker"><circle r="17" fill="#142330" stroke="#c8bab0" stroke-width="2"/>'+stamp("assets/marauder.webp",27)+'<circle cx="13" cy="13" r="9" fill="#172632" stroke="#eac4a0"/><text x="13" y="17" font-size="12" fill="white">'+invaded+'</text></g>');
        inspectTarget(at,"marauder",marauderCount(invaded)+(invaded>=3?" · Conquered; production is blocked":" · Produces normally"),17);
      }
    }
    if(infected){
      art+=group(coords(t),'<g class="sentinel-outbreak">'+sentinel(24,infected)+'</g>');
      if(!targets.has(id))inspectTarget(coords(t),"sentinel","Sentinels · "+infected+" on this hex. Production is blocked. Play a Guardian card to clear one.",24);
    }
    if(dry)art+=group(coords(t),'<path d="M-18 18L18 -18" stroke="#40474a" stroke-width="4"/>');
    if(s.pipeline&&Object.hasOwn(s.pipeline.sites,id)){
      const built=s.pipeline.sites[id],state=s.pipeline.complete?"flowing":built?"built":"unbuilt";
      const at=offset(coords(t),41,-29),fill=state==="flowing"?"#4bc4ff":state==="built"?"#919ca1":"none";
      art+=group(at,'<g class="pipeline-chit" data-state="'+state+'"><circle r="16" fill="#162636" stroke="#cfdbdc" stroke-width="2"/><path transform="scale(.8)" d="M0 -10C-4 -3 -9 2 -9 7A9 9 0 0 0 9 7C9 2 4 -3 0 -10Z" fill="'+fill+'" stroke="#c5e4eb" stroke-width="1.7"/></g>');
      if(!targets.has(id))inspectTarget(at,"pipeline","Pipeline · "+(state==="flowing"?"Water flowing":state==="built"?"Built, awaiting network completion":"Ready two Guardians at this site to build."),16);
    }
    if(s.effect?.destination===id||s.effect?.kind==="number-source"&&selection===id)art+=group(coords(t),'<circle class="number-transfer" r="33" fill="none" stroke="#ffd54d" stroke-width="4"/>');

    // Layer the Trade Envoy over the resource artwork, beside the number.
    if(s.envoy?.tile===id)art+=group(offset(coords(t),41,-29),'<g class="trade-envoy" role="img" aria-label="Trade Envoy"><circle r="16" fill="#162636" stroke="'+crew[s.envoy.owner].color+'" stroke-width="3"/>'+stamp("assets/trading-cargo-packages.webp",26)+'</g>');
    if(fixture && k!=="unknown" && previous?.profile===s.config.profileId && previous.revision<s.revision && previous.fog.has(id))
      art+=poly+'class="fog-reveal" fill="white"/>';
    hits +=
      poly +
      (targets.has(id)||seat===null
        ? target(id, name)
        : `role="img" data-id="${id}" aria-label="${name}" class="terrain-hit"`) +
      "/>";
    if (targets.has(id)) {
      for (const side of t.sides)
        if (!borders.has(side))
          borders.set(side, boundary(graph.edges.get(side)));
    }
  });
  if(p5?.canyonPaths)for(const path of p5.canyonPaths){
    const points=path.map(id=>coords(graph.tiles.find(t=>t.id===id)));
    const last=graph.tiles.find(t=>t.id===path.at(-1)),exit=last.sides.find(e=>p5.bridgeSites.includes(e)&&graph.edges.get(e).tiles.length===1);
    if(exit)points.push(mid(...graph.edges.get(exit).ends.map(point)));
    const d="M"+points.join("L");
    fills+='<g class="canyon-track" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'" stroke="#684637" stroke-opacity=".58" stroke-width="11"/><path d="'+d+'" stroke="#b58b6e" stroke-opacity=".7" stroke-width="5"/></g>';
  }
  if((p5??p6)?.surveySites)for(const site of (p5??p6).surveySites){
    const [x,y]=site.center;
    const at=coords({x,y}),corners=[[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]].map(([a,b])=>coords({x:x+a,y:y+b}));
    include(at,78,90);
    for(const corner of corners)includeGuide(corner);
    fills+='<polygon class="survey-hex" points="'+corners.join(" ")+'" fill="#52605b" fill-opacity=".55" stroke="#4c4c4c" stroke-width="2"/>';
    art+=group(at,stamp("assets/prosperity/survey-site.png",108)+'<circle r="24" fill="#fff1d0" stroke="#362423" stroke-width="2"/><text y="4" font-size="24" fill="'+([6,8].includes(site.number)?'#a82216':'#201a18')+'">'+site.number+'</text>'+Array.from({length:6-Math.abs(7-site.number)},(_,j)=>'<circle cx="'+((j-(5-Math.abs(7-site.number))/2)*7)+'" cy="11" r="2.4" fill="'+([6,8].includes(site.number)?'#a82216':'#201a18')+'"/>').join(""));
    inspectTarget(at,"survey-site","Survey Site · Rolls "+site.number+" produce Samples",45);
  }
  oldFog.set(map,{profile:s.config.profileId,revision:s.revision,fog});
  // Draw each shared boundary once, behind roads and structures.
  art += `<path d="${edges.map((e) => "M" + e.ends.map(point).join("L")).join("")}" stroke="#f5c199" stroke-opacity=".75" stroke-width="1.4" fill="none"/>`;
  if (borders.size)
    art += `<path class="pirate-boundaries" fill="none"/><path class="tile-cue" fill="none"/>`;
  for (const { id, ends } of edges) {
    const [a, b] = ends.map(point),
      owner = s.roads[id] ?? s.rovers?.[id];
    const line = '<polyline points="' + [a, b].join(" ") + '" ';
    if (owner !== undefined)
      art +=
        line + `class="road" ${s.outbreak?.blockedRoads.includes(id)?'opacity=".35"':""} stroke="${crew[owner].color}" stroke-width="10"/>`;
    else art += group(mid(a, b), '<circle r="3" fill="'+(p5?.bridgeSites?.includes(id)?"#4c4c4c":"#ffdaaa")+'"/>');
    const reward=s.expedition?.rewards[id];
    if(reward){
      const disc='<circle r="20" fill="#192e39" stroke="#e6ae6c" stroke-width="3"/>';
      const icon=reward.kind==="point"?'<text y="6" font-size="18" fill="#ffc887">+1</text>':
        reward.kind==="card"?stamp("assets/cache.svg",36):
        reward.resource==="any"?'<text y="5" font-size="14" fill="white">3:1</text>':stamp(resourceFile(reward.resource),29);
      const at=mid(a,b);
      const pos=targets.has(id)?offset(at,(a[1]-b[1])*.5,(b[0]-a[0])*.5):at;
      const benefit=reward.kind==="point"?"1 VP":reward.kind==="card"?(usesProgress(s)?"a progress card":"a development card"):
        reward.resource==="any"?"a 3:1 trade station":"a 2:1 "+terrains[reward.resource][1]+" station";
      inspectTarget(pos,"reward","Reach this edge with a Rover to collect "+benefit+".");
      if(pos!==at)art+=`<path d="M${at}L${pos}" stroke="#e6ae6c" stroke-width="2"/>`;
      art+=group(pos,'<g class="edge-reward">' +disc+icon+'</g>');
    }
    if(s.fleet?.lanes[owner]?.armour.includes(id))
      art+=group(mid(a,b),`<circle class="rover armour" r="16.5" fill="#152331" stroke="${crew[owner].color}" stroke-width="3.75"/>`+stamp("assets/armour.svg",31.5));
    else if(s.rovers?.[id]!==undefined)
      art+=group(mid(a,b),`<circle class="rover" r="14.25" fill="#152331" stroke="${crew[owner].color}" stroke-width="3"/>`+stamp("assets/rover.svg",27));
    if(s.bridges?.[id]!==undefined)art+=group(mid(a,b),'<g class="bridge"><circle r="14.25" fill="#152331" stroke="'+crew[s.bridges[id]].color+'" stroke-width="3"/>'+stamp("assets/prosperity/bridge.svg",27)+'</g>');
    // Carrier is a circular neutral chit, not a directional route segment.
    // Translate to the edge centre; keep its artwork upright on every edge.
    if(s.carriers?.pieces?.some(c=>c.edge===id))art+=group(mid(a,b),'<g class="carrier" data-edge="'+id+'"><circle r="14.25" fill="#28343c" stroke="#e1cdb7" stroke-width="3"/>'+stamp("assets/prosperity/carrier.png",27)+'</g>');
    if(s.invasion?.guardians?.[id]){const u=s.invasion.guardians[id];art+=group(mid(a,b),'<g class="edge-guardian" transform="scale(.82)">'+helmet(u.rank,u.ready,crew[u.owner].color)+'</g>');}
    if(s.freight?.obstacles?.some(o=>o.edge===id))art+=group(mid(a,b),'<g class="freight-obstacle"><circle r="14.25" fill="#18232b" stroke="#b9b3ad" stroke-width="2"/>'+stamp("assets/marauder.webp",26)+'</g>');
    hits += group(
      mid(a, b),
      '<circle r="22" ' +
        target(
          id,
          owner === undefined
            ? (p5?.bridgeSites?.includes(id)?"Canyon crossing":reward?reward.kind+" reward "+(reward.resource??""):fixture?"Empty route site":"Empty road site")
            : (s.fleet?.lanes[owner]?.armour.includes(id)?"Armoured Rover · ":s.rovers?.[id]!==undefined?"Rover · ":s.bridges?.[id]!==undefined?"Bridge · ":"Road · ") + crew[owner].name,
        ) +
        "/>",
    );
  }
  for (const v of graph.vertices.keys()) {
    const piece = s.buildings[v];
    const center=graph.vertices.get(v).facilityCenter||p5&&Object.values(p5.facilitySites??{}).some(f=>f.center===v);
    let shape = center?"":'<circle r="6" fill="#322521" stroke="#efc69a" stroke-width="2"/>';
    if (piece) {
      const color =
        piece.owner === null ? colors[piece.color] : crew[piece.owner].color;
      const base = piece.kind === "base";
      shape =
        `<circle r="${markerRadius(piece)}" fill="#162330" stroke="${color}" stroke-width="4"/>` +
        (base
          ? group([0, -3], stamp("assets/base.webp", 52))
          : stamp("assets/habitat.svg", 43));
    }
    if(p6&&piece?.kind==="depot")shape=discoveryDepotArt(piece.owner===null?colors[piece.color]:crew[piece.owner].color);
    const unit=s.units?.[v];
    if(unit)shape='<g class="guardian-chit" transform="scale(.82)">'+helmet(unit.rank,unit.ready,crew[unit.owner].color)+'</g>';
    if(piece?.baseTrack)shape=baseArt(piece.baseTrack,crew[piece.owner].color);
    if(piece?.perimeter)shape+=wall(crew[piece.owner].color);
    if(s.fleet&&!piece){
      s.fleet.lanes.forEach((l,i)=>{
        if(l.beach!==v&&l.fort!==v)return;
        const fort=l.fort===v;
        const shift=targets.has(v)?[0,-46]:[0,0];
        inspectTarget(offset(point(v),...shift),fort?"outpost":"landing",fort?
          "Pirate Outpost · "+countLabel(l.lairs,"defence")+" left. Each victory removes one.":
          "Landing site · Build your Habitat here on the way to your outpost.");
        shape=group(shift,'<circle r="23" fill="#132231" stroke="'+crew[i].color+'" stroke-width="5"/>'+
          (l.fort===v
            ? stamp("assets/outpost.svg",32,-4)+'<circle cy="13" r="10" fill="#09121c"/><text y="18" font-size="15" fill="white">'+l.lairs+'</text>'
             : '<g class="landing-pad" fill="none"><circle r="16" fill="#354956" stroke="#c8d4d5" stroke-width="2"/>'+
              '<circle r="16" stroke="#ff9f31" stroke-width="4" stroke-dasharray="6 19.13"/>'+
              '<circle r="9" stroke="white" stroke-width="2"/><circle r="4" stroke="#c8d4d5" stroke-width="2"/></g>'));
      });
    }
    if(s.projects){
      const mark=fixture.markers.find(m=>m.at===v&&m.target==="vertex");
      const project=mark&&projects.find(p=>p.marker===mark.type);
      if(project){
        const file="assets/project-"+project.id+".svg";
        const badge=piece||targets.has(v);
        const pos=badge?[25,-25]:[0,0];
        inspectTarget(offset(point(v),...pos),"project",project.name+" · Building here meets the site requirement. Reserve separately.",badge?13:20);
        if(badge)shape+=group(pos,'<circle class="project-badge" r="13" fill="#132231" stroke="white" stroke-width="1.5"/>'+stamp(file,24));
        else shape=stamp(file,40);
      }
      if(!piece&&mark?.type==="excluded"&&s.phase.startsWith("initial"))shape='<path d="M-9 -9L9 9M-9 9L9 -9" stroke="#ffdd99" stroke-width="5"/>';
    }
    const site=s.research?.sites.find(t=>t.at===v);
    if(site){
      inspectTarget(point(v),"research","Research Station · Roll "+site.number+" supplies linked players with data. "+site.supply+" left here.");
      shape='<g class="research-site"><circle r="24" fill="#102a36" stroke="#95d7df" stroke-width="3"/>'+
        '<g opacity=".38">'+stamp("assets/research.svg",58,-2)+'</g>'+
        '<text y="3" font-size="22" fill="white">'+site.number+'</text>'+
        '<text y="17" font-size="13" fill="white">×'+site.supply+'</text>'+
        site.linked.map((id,i)=>'<circle cx="'+((i-(site.linked.length-1)/2)*10)+'" cy="23" r="5" stroke="#132433" fill="'+crew[id].color+'"/>').join("")+'</g>';
    }
    if(s.supplyPods?.locations.includes(v)){
      const pos=piece||unit?[25,-25]:[0,0];
      shape+=group(pos,'<g class="supply-pod"><circle r="18" fill="#162330" stroke="#f8d2a0" stroke-width="2"/>'+stamp("assets/supply-pod.svg",35)+'</g>');
      if(!targets.has(v))inspectTarget(offset(point(v),...pos),"supply-pod","Supply Pod · Reach this location by a route to discover its reward.",18);
    }
    const encounter=s.encounters?.locations.find(t=>t.vertex===v);
    if(encounter){
      const pos=piece||unit?[25,-25]:[0,0];
      shape+=group(pos,'<g class="sentinel-encounter">'+sentinel(piece||unit?15:19,encounter.rank)+'</g>');
      if(!targets.has(v)&&!unit)inspectTarget(offset(point(v),...pos),"encounter","Rogue Sentinel · "+(encounter.rank?"Known rank "+encounter.rank:"Rank concealed until confrontation.")+" A ready Guardian can confront it.",18);
    }
    if(s.outbreak?.blockedBuildings.includes(v))shape='<g opacity=".45">'+shape+'</g>';
    art += group(point(v), shape);
    hits += group(
      point(v),
      '<circle r="22" ' +
        target(
          v,
          unit?"Guardian "+unit.rank+(unit.ready?" ready":" standby"):piece?.baseTrack?pretty(piece.baseTrack)+" Base":piece
            ? piece.owner === null
              ? "Neutral Habitat"
              : (piece.kind==="depot"?"Depot":structureLabel(piece)) + " · " + crew[piece.owner].name
            : site?"Research station · "+site.number+" · "+site.supply+" data":"Empty Habitat site",
        ) +
        "/>",
    );
  }
  let stationChits="";
  const occupiedTips=[];
  const obstructions=graph.tiles.filter(t=>t.id===s.travel || t.id===s.pirate ||
    s.fleet && fixture.markers.some(m=>m.type==="convoy" && m.at===t.id)).map(coords);
  s.stations.forEach(({ resource: k, edge }) => {
    const link = graph.edges.get(edge),
      ends = link.ends.map(point),
      [x, y] = mid(...ends);
    // Rotate the base by 90 degrees and take the outward normal.
    const dx = ends[1][0] - ends[0][0],
      dy = ends[1][1] - ends[0][1];
    const ground=fixture && graph.tiles.find(t=>link.tiles.includes(t.id) &&
      !["open","unknown"].includes(s.tiles.find(a=>a.id===t.id).resource));
    const [gx,gy]=ground?coords(ground):[0,0];
    const sign = Math.sign((x-gx) * dy - (y-gy) * dx);
    const side = Math.hypot(dx, dy);
    const altitude = (side * Math.sqrt(3)) / 2;
    const along = (distance) => [
      x + (sign * dy * distance) / side,
      y - (sign * dx * distance) / side,
    ];
    const apex = along(altitude);
    // A shared open hex can contain a Pirate or several triangle tips.
    const overlaps = ([a,b]) => Math.hypot(a-apex[0],b-apex[1]) < 44;
    const inset = obstructions.some(overlaps) || occupiedTips.some(overlaps);
    const pos = inset ? along(altitude-43) : apex;
    occupiedTips.push(apex);
    let pad = fixture ? along(altitude+64) :
      Math.abs(x) > Math.abs(y)
        ? [pos[0] + Math.sign(x) * 72, pos[1]]
        : [pos[0], pos[1] + Math.sign(y) * 66];
    if(raidLayout?.pads[edge]){const [px,py]=raidLayout.pads[edge];pad=[px,py+9];}
    include(pos, 34, 22);
    include([pad[0], pad[1] - 15], 32, 40);
    const any = k === "any";
    // Coastal triangles share the terrain layer under every road and building.
    fills +=
      `<g class="station-art"><polygon points="${[ends[0], apex, ends[1]].join(" ")}" fill="#926144" stroke="#ffcc92" stroke-width="2"/>` +
      group(
        along(inset?14:altitude / 3),
        stamp("assets/trading-cargo-packages.webp", inset?15:fixture?25:36),
      ) +
      group(
        [pad[0], pad[1] - 9],
        (fixture && landing!==edge?"":stamp("assets/pad.svg", 64)) +
          (landing === edge
            ? '<g class="rocket">' + stamp("assets/ship.svg", 60, -15) + "</g>"
            : ""),
      ) +
      "</g>";
    stationChits += group(
        pos,
        `<circle pointer-events="all" class="rate" r="${inset?12:17}" fill="#162635" stroke="#ffbf7f" stroke-width="2"/>` +
          (any ? `<text y="5" font-size="${inset?11:15}" fill="white">3:1</text>` : stamp(resourceFile(k),inset?19:28)),
      );
  });
  art+=facilityChits;
  if(s.freight)for(const h of s.freight.haulers)if(h.position&&graph.vertices.has(h.position)){
    const same=s.freight.haulers.filter(x=>x.position===h.position);
    const shift=same.length>1?[(same.indexOf(h)-(same.length-1)/2)*17,-17]:s.buildings[h.position]?[22,-19]:[0,0];
    const at=offset(point(h.position),...shift);
    art+=group(at,'<g class="hauler" role="img" aria-label="Hauler · '+crew[h.owner].name+'"><circle r="14.25" fill="#182632" stroke="'+crew[h.owner].color+'" stroke-width="3"/>'+stamp("assets/prosperity/hauler.png",27)+'</g>');
    if(seat===null||h.owner!==seat)inspectTarget(at,"hauler","Hauler · "+crew[h.owner].name+" · Level "+h.level,15);
  }
  if(p6){const d=discoveryOverlay(s,crew,graph,coords,{seat,guideEnvelope:{left:discoveryGuideBounds.left-42,right:discoveryGuideBounds.right+42},selection:s.discovery?.movement?.selected??selection,targets,include,canSelectRover:r=>actions.some(a=>(a.type==="discoverySelectRover"||mode==="samplePay"&&a.type==="sampleRedeem"&&a.reward==="movement")&&a.rover===r.id)||s.discovery.movement?.selected===r.id});art+=d.art;hits+=d.hits;inspections+=d.inspections;}
  // A neighbouring triangle or its landing animation cannot paint over a rate.
  fills += stationChits;
  if (selection && s.phase !== "pirate" && (graph.vertices.has(selection)||graph.edges.has(selection))) {
    const edge = graph.edges.get(selection);
    const center = edge ? mid(...edge.ends.map(point)) : point(selection);
    art += group(
      center,
      `<circle class="build-site" r="${s.buildings[selection] ? 29 : 22}" fill="none" stroke="white" stroke-width="4"/>`,
    );
  }
  map.innerHTML = '<g pointer-events="none">' + fills + art + "</g>" + hits + inspections;
  if (borders.size) {
    // Partition the same trimmed segments so a shared side is only painted once.
    const paint = (focus) => {
      const marked = new Set(
        graph.tiles
          .filter((t) => t.id === selection || t.id === focus)
          .flatMap((t) => t.sides),
      );
      let normal = "",
        cue = "";
      for (const [side, line] of borders) {
        if (marked.has(side)) cue += line;
        else normal += line;
      }
      map.querySelector(".pirate-boundaries").setAttribute("d", normal);
      map.querySelector(".tile-cue").setAttribute("d", cue);
    };
    paint();
    for (const tile of map.querySelectorAll("polygon.legal")) {
      tile.onfocus = () => paint(tile.dataset.id);
      tile.onblur = () => paint();
    }
  }
  if(discoveryGuideBounds)bounds.guides=discoveryGuideBounds;
  else if ((raid || s.freight) && map.isConnected) {
    const route = map.querySelector(".raid-route")?.getBBox();
    // Use the actual visual artwork (including station pads), not a symmetric
    // pan safety rectangle. Keep the same gutter on both sides of the board.
    const picture = map.firstElementChild.getBBox();
    bounds.guides = {left:Math.min(route?.x??picture.x,picture.x), right:picture.x+picture.width};
  }
  return bounds;
}
