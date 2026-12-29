import {count,types,boardFor} from "./world.js";
export function territory(s,g){
  const seats=s.config.seats;
  const colors=boardFor(seats).colors;
  const available=new Set(g.markers.filter(m=>m.type==="start").map(m=>m.color));
  const assigned=s.players.map(p=>colors[s.config.assignment?.colors[p.id]??p.id]);
  const missing=[...available].filter(c=>!assigned.includes(c));
  const lanes=assigned.map((c,id)=>{
    const color=available.has(c)?c:missing.shift();
    const at=type=>g.markers.find(m=>m.type===type&&m.color===color).at;
    const start=at("start"),edge=at("rover");
    s.buildings[start]={owner:id,kind:"habitat"};
    s.rovers[edge]=id;
    return {color,start,beach:at("beach"),fort:at("outpost"),lairs:3,line:[edge],armour:[]};
  });
  s.fleet={lanes,position:0,battle:null,raid:null};
  s.deck=s.deck.filter(k=>seats!==3||k!=="point").map(k=>k==="point"?"guardian":k);
}
const other=(g,e,v)=>g.edges[e].ends.find(w=>w!==v);
const distances=new WeakMap();
export function distance(g,target){
  if(!distances.has(g))distances.set(g,new Map());
  const cache=distances.get(g);
  if(!cache.has(target)){
    const d={[target]:0},queue=[target];
    for(const v of queue)for(const e of g.incident[v]){
      if(!(g.edges[e].tiles.length===1||g.edges[e].tiles.some(t=>g.regions["."].includes(t))))continue;
      const w=other(g,e,v);
      if(w in d)continue;
      d[w]=d[v]+1;queue.push(w);
    }
    cache.set(target,Object.freeze(d));
  }
  return cache.get(target);
}
export function trail(g,lane){
  const vertices=[lane.start];
  for(const e of lane.line)vertices.push(other(g,e,vertices.at(-1)));
  const tip=vertices.at(-1),reached=vertices.includes(lane.beach);
  const goal=reached?lane.fort:lane.beach,d=distance(g,goal);
  const next=g.incident[tip].filter(e=>d[other(g,e,tip)]===d[tip]-1&&
    (g.edges[e].tiles.length===1||g.edges[e].tiles.some(t=>g.regions["."].includes(t)))&&!lane.line.includes(e));
  return {vertices,tip,reached,next};
}
// A vacated origin can be replaced by another owned eastern coastline.
// A local trip never becomes a second line to the western territories.
function origin(s,g,id,lane,edge){
  return g.edges[edge].ends.find(v=>g.initial.includes(v)&&s.buildings[v]?.owner===id&&
    trail(g,{...lane,start:v,line:[]}).next.includes(edge));
}
export function extend(s,g,id,edge,from){
  const l=s.fleet.lanes[id];
  if(from&&from===l.line.at(-1))l.line.pop();
  if(from&&l.armour.includes(from))l.armour[l.armour.indexOf(from)]=edge;
  if(!l.line.length){
    const start=origin(s,g,id,l,edge);
    if(start)l.start=start;
  }
  if(trail(g,l).next.includes(edge))l.line.push(edge);
}
export function laneOptions(s,g,id,actions,rover,remove){
  const lane=s.fleet.lanes[id],line=lane.line;
  const path=trail(g,remove===line.at(-1)?{...lane,line:line.slice(0,-1)}:lane);
  const east=v=>g.initial.includes(v);
  return actions.filter(({edge})=>{
    const ends=g.edges[edge].ends;
    if(!rover)return ends.every(east);
    if(path.next.includes(edge))return true;
    if(path.vertices.length===1&&origin(s,g,id,lane,edge))return true;
    return ends.every(east)&&ends.every(v=>!path.vertices.includes(v)||s.buildings[v]?.owner===id);
  });
}
export function convoy(s,g,draw,request){
  const f=s.fleet;
  f.battle=null;
  if(!s.travel){f.raid=null;return;}
  const path=g.markers.filter(m=>m.type==="convoy"),power=Math.min(...s.dice);
  f.position=(f.position+power)%path.length;
  const m=path[f.position];s.travel=m.at;
  const raid=f.raid={power,safe:m.skip,results:[]};
  if(m.skip)return;
  const tile=g.tiles.find(t=>t.id===m.at);
  for(const id of new Set(tile.corners.map(v=>s.buildings[v]?.owner).filter(Number.isInteger))){
    const p=s.players[id],advantage=f.lanes[id].armour.length-power;
    let lost=0;
    if(advantage>0)request(s,id);
    if(advantage<0){
      const n=1+Object.values(s.buildings).filter(b=>b.owner===id&&b.kind==="base").length;
      while(lost<n&&count(p.hand)){
        let index=draw(count(p.hand));
        const k=types.find(k=>(index-=p.hand[k])<0);
        p.hand[k]--;s.bank[k]++;lost++;
      }
    }
    raid.results.push({id,lost,result:Math.sign(advantage)});
  }
}
export function raidChoices(s){
  const players=s.players.filter(p=>p.id!==s.active&&count(p.hand));
  const low=Math.min(...players.map(p=>p.losses));
  return [{type:"pirate",victim:null},...players.filter(p=>!s.config.fair||p.losses===low)
    .map(p=>({type:"pirate",victim:p.id}))];
}
export function siege(s,g,draw){
  const id=s.active,f=s.fleet,l=f.lanes[id];
  if(!l.lairs||trail(g,l).tip!==l.fort)return false;
  const die=draw(6)+1,power=l.line.filter(e=>l.armour.includes(e)).length;
  const lost=power>die?0:power===die?1:2;
  f.battle={id,die,power,lost,turn:s.turn};
  if(lost){
    const removed=l.line.splice(-lost);
    for(const edge of removed)delete s.rovers[edge];
    l.armour=l.armour.filter(e=>!removed.includes(e));
  }else if(!--l.lairs){
    s.buildings[l.fort]={owner:id,kind:"habitat"};
    if(f.lanes.every(a=>!a.lairs))s.travel=null;
  }
  return true;
}
