// Supply Pod faces and pending work are authoritative only. Public map
// markers indicate undiscovered locations, never the shuffled reward face.
import {shuffle,types,requireRule} from "./world.js";
import {queueEffects,currentEffect} from "./continuation.js";
import {ledgerFor} from "../profiles.js";
import {move} from "./actions.js";
import {deal,release} from "./card-stock.js";
import * as F from "./frontier.js";

const faces=[...Array(5).fill("one"),...Array(4).fill("two"),...Array(3).fill("bundle"),
 ...Array(4).fill("progress"),...Array(4).fill("routes")];
export function initializePods(s,graph,draw){
 const stock=Object.fromEntries(faces.map((face,i)=>["pod-"+i,face]));
 const ids=shuffle(Object.keys(stock),draw);
 const sites=graph.markers.filter(m=>m.type==="pod");
 const unclaimed=Object.fromEntries(sites.map(m=>[m.at,ids.pop()]));
 const secure=s.config.scenarioId==="deep-frontier";
 s.scenario.pods={stock,unclaimed,reserve:secure?[]:ids,removed:secure?ids:[],spent:[],
   secured:s.players.map(()=>[]),harbors:[...types],pendingPort:s.players.map(()=>false),
   islandClaims:s.players.map(()=>[]),work:[],resume:null};
}
const pods=s=>s.scenario.pods;
const secureMode=s=>s.config.scenarioId==="deep-frontier";
export function podView(s){
 const p=pods(s);
 return {locations:Object.keys(p.unclaimed),secured:p.secured.map(x=>x.length),
   reserve:p.reserve.length,pendingPort:[...p.pendingPort]};
}
const visibleResources=s=>types.filter(k=>s.bank[k]>0);
const transfer=(s,id,k,n=1)=>{const amount=Math.min(s.bank[k],n);if(amount)move(s.bank,s.players[id].hand,{[k]:amount},s.config.seats,ledgerFor(s.config));};
function portSites(s,id){
 const p=pods(s),g=F.geometry(s);
 const occupied=new Set(s.stations.flatMap(t=>g.edges[t.edge].ends));
 return Object.values(g.edges).filter(e=>{
   const adjacent=e.tiles.map(k=>s.tiles.find(t=>t.id===k).resource);
   return !adjacent.includes("unknown")&&adjacent.filter(r=>r!=="open").length===1&&
     e.ends.every(v=>!occupied.has(v))&&e.ends.some(v=>s.buildings[v]?.owner===id);
 }).flatMap(e=>p.harbors.map(k=>k+"|"+e.id));
}
export function podTargets(s,e){
 const p=pods(s),id=e.actor;
 switch(e.key){
  case "pod-choice":return p.secured[id].length<4?["open","secure"]:["open"];
  case "pod-resource":return visibleResources(s);
  case "pod-progress":return Object.keys(s.progressStock.piles).filter(k=>s.progressStock.piles[k].length);
  case "pod-route":return [...F.placements(s,id,"road"),...F.placements(s,id,"rover")].map(a=>a.type+"|"+a.edge);
  case "pod-port":return portSites(s,id);
  case "pod-overflow":return s.progressStock.players[id].privateIds;
  default:throw Error("Unknown Supply effect");
 }
}
export const podPreview=(s,e)=>e.key==="pod-choice"?pods(s).stock[e.payload.id]:undefined;
const queue=(s,actor,kind,key,payload=null)=>{
 s.effects=queueEffects(s.effects,"effect",[{actor,kind,key,payload}],s.config.seats);
 s.phase="effect";
};
function begin(s){
 const p=pods(s);
 if(p.resume===null)p.resume=s.phase;
 s.phase="effect";
}
function expend(s,id,actor){
 const p=pods(s);requireRule(!p.spent.includes(id)&&!p.secured.some(x=>x.includes(id)),"Already assigned pod");
 p.spent.push(id);p.work.unshift({kind:"reward",id,actor});
}
export function podRoute(s,event){
 const p=pods(s),g=F.geometry(s),edge=g.edges[event.edge],work=[];
 // Commit endpoints are deterministic; capture each once, then all terrain
 // touched by the route. Child free routes prepend their own work.
 for(const v of edge.ends){
   const id=p.unclaimed[v];
   if(id){delete p.unclaimed[v];work.push({kind:"pod",id,actor:event.actor});}
 }
 for(const tile of new Set(edge.ends.flatMap(v=>g.vertices[v].tiles)))
   if(s.tiles.find(t=>t.id===tile).resource==="unknown")work.push({kind:"discover",tile,actor:event.actor});
 if(work.length){begin(s);p.work.unshift(...work);}
 advancePods(s);
}
export function maybePodPort(s,actor){
 const p=pods(s);
 if(!p.pendingPort[actor]||!portSites(s,actor).length||
    p.work.some(x=>x.kind==="port"&&x.actor===actor)||
    currentEffect(s.effects)?.key==="pod-port")return;
 begin(s);p.work.unshift({kind:"port",actor});advancePods(s);
}
export function advancePods(s){
 const p=pods(s);
 if(p.resume===null||currentEffect(s.effects))return;
 while(p.work.length){
   const w=p.work.shift(),{kind,actor,id}=w;
   if(kind==="pod"){
     if(secureMode(s)&&p.secured[actor].length<4){queue(s,actor,"pod-choice","pod-choice",{id});return;}
     expend(s,id,actor);continue;
   }
   if(kind==="reward"){
     const face=p.stock[id];
     if(face==="bundle"){for(const k of ["F","O","M"])transfer(s,actor,k);continue;}
     if(face==="one"||face==="two"){
       for(let i=0;i<(face==="one"?1:2);i++)p.work.unshift({kind:"resource",actor});
     }else if(face==="progress")p.work.unshift({kind:"progress",actor});
     else if(face==="routes")p.work.unshift({kind:"route",actor},{kind:"route",actor});
     else throw Error("Invalid Supply reward");
     continue;
   }
   if(kind==="discover"){
     const t=s.tiles.find(x=>x.id===w.tile);
     if(t.resource!=="unknown")continue;
     t.resource=s.fog.terrain.pop();requireRule(t.resource,"Empty concealed terrain");
     if(["barren","open"].includes(t.resource)){
       if(!secureMode(s)&&p.reserve.length)p.work.unshift({kind:"pod",id:p.reserve.pop(),actor});
       continue;
     }
     t.number=s.fog.numbers.pop();requireRule(t.number,"Empty concealed number");
     if(t.resource==="hub")p.work.unshift({kind:"resource",actor});
     else transfer(s,actor,t.resource);
     continue;
   }
   const key="pod-"+kind,e={key,actor};
   if(!podTargets(s,e).length)continue;
   queue(s,actor,({resource:"resource",progress:"track",route:"route",port:"edge",overflow:"progress-card"})[kind],key);
   return;
 }
 s.phase=p.resume;p.resume=null;
}
export function resolvePodEffect(s,e,target){
 const p=pods(s),actor=e.actor;
 switch(e.key){
  case "pod-choice":{
    const id=e.payload.id;
    if(target==="secure"){
      requireRule(p.secured[actor].length<4,"Supply limit");
      p.secured[actor].push(id);
      if(p.secured[actor].length===2){p.pendingPort[actor]=true;p.work.unshift({kind:"port",actor});}
    }else expend(s,id,actor);
    break;
  }
  case "pod-resource":transfer(s,actor,target);break;
  case "pod-progress":
    requireRule(deal(s.progressStock,actor,target),"Unavailable progress pile");
    if(actor!==s.active&&s.progressStock.players[actor].privateIds.length>4)
      p.work.unshift({kind:"overflow",actor});
    break;
  case "pod-overflow":release(s.progressStock,actor,target);break;
  case "pod-route":{
    const [type,edge]=target.split("|");
    F.commitRoute(s,actor,{type,edge});
    // The owning engine flushes the child route before the next obligation.
    return;
  }
  case "pod-port":{
    const [resource,edge]=target.split("|");
    requireRule(p.harbors.includes(resource)&&p.pendingPort[actor],"Invalid Supply station");
    p.harbors.splice(p.harbors.indexOf(resource),1);
    p.pendingPort[actor]=false;s.stations.push({edge,resource});
    break;
  }
  default:throw Error("Unknown Supply effect");
 }
 advancePods(s);
}
export function podHandBonus(s,id){return pods(s)?.secured[id]?.length?2:0;}
export function podPoints(s,id){return Math.max(0,(pods(s)?.secured[id]?.length??0)-2);}
export function salvageRegion(s,id,vertex){
 if(s.phase==="initialHabitat")return;
 const p=pods(s),g=F.geometry(s),byId=new Map(s.tiles.map(t=>[t.id,t])),seen=new Set();
 for(const seed of g.vertices[vertex].tiles){
   if(seen.has(seed)||!F.land(byId.get(seed)))continue;
   const known=new Set([seed]),queue=[seed];seen.add(seed);
   for(const key of queue){
     const t=g.tiles.find(t=>t.id===key);
     for(const n of t.neighbors)if(n!==null&&!known.has(n)&&F.land(byId.get(n))){known.add(n);seen.add(n);queue.push(n);}
   }
   if(queue.some(k=>g.tiles.find(t=>t.id===k).region==="home"))continue;
   if(p.islandClaims[id].some(old=>old.some(k=>known.has(k))))continue;
   p.islandClaims[id].push(queue);s.territories[id].bonus.push(queue[0]);
 }
}
